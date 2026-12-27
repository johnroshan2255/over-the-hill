import { isMobileDevice } from '../rendering/quality/DeviceProfile'
import { PAINTS, VEHICLES, vehicleDef, type VehicleDef } from '../gameplay/vehicle/catalogue'
import { bought, fitted, notFor, numbersOf, PART_STATS, PARTS, partDef, priceOf, upgradedCount, upgradedSpec, type CarNumbers, type Part, type Upgrades } from '../gameplay/vehicle/upgrades'
import { carPrice, KIT, owns, PAINT_PRICE, type Journal } from '../journal'
import { loadSettings, saveSettings, type CarId, type RideId, type Settings } from '../settings'
import { accountSlot, loadAccount, myRewards, putLook, type Feats } from '../net/api'
import EVENTS from '../../../proto/events.json'
import { MOTO_ON } from '../oth/features'
import type { Frame } from '../oth/GarageSet'
import './garage.css'

/**
 * THE GARAGE (2026-12-03 — docs/GARAGE.md; the user's picture: GTA's Los Santos Customs in our colours): one screen,
 * three places —
 *  - IN A GARAGE in the world ('shop' — driven into a repair shop's yellow circle): over the car itself in the bay,
 *    the door down, the camera turned round it by a drag, A / D, the wheel, or a view (front, side, rear, top, wheel);
 *    F hides everything but the car (360° INSPECT). The car looked at is the one in the bay — another picked in VEHICLE
 *    is brought in to be seen, a paint looked at is on it before it's bought.
 *  - from the PAUSE menu ('pause' — the user: "in co-op the player can go to settings, the garage, and upgrade") and
 *    the TITLE screen ('title'): the same tabs over the car's picture in its paint.
 * The tabs: VEHICLE (pick or buy), UPGRADE (engine, gearbox, suspension, tyres, brakes, utility, armour — each in
 * levels, each changing how the car drives: gameplay/vehicle/upgrades.ts), PAINT (a respray, PAINT_PRICE ◆), REPAIR
 * (the damage, mended at a garage; kits), DRIVING (the settings), RANGER (what the co-op events have earned).
 * Plain DOM, square edges, condensed upper-case type, near-black panels, the amber accent; built once per change.
 */
export type GarageWhere = 'shop' | 'pause' | 'title'
export type GarageView = 'orbit' | 'front' | 'side' | 'rear' | 'top' | 'wheel'
export const GARAGE_VIEWS: GarageView[] = ['orbit', 'front', 'side', 'rear', 'top', 'wheel']

/** The car's damage as the REPAIR tab shows it (Damage.ts report). */
export interface RepairReport { engine: number; body: number; glass: number; lamps: number; wheels: number; doors: number; wrecked: boolean }

export interface GarageHost {
  where: GarageWhere
  /** (a garage in the world) its name */
  shopName?: string
  /** The purse and what's owned as they are now. */
  journal(): Journal
  /** Pay `price` ◆ — false: not enough. The journal kept, the HUD told. */
  spend(price: number): boolean
  /** The journal changed (a car bought, an upgrade fitted): keep it. */
  keep(): void
  /** The car being driven (in a garage: the one in the bay). */
  current(): string
  /** A ride picked (owned): taken — in a garage at once (it's the car in the bay), from the pause menu as it closes. */
  onPick?(ride: RideId, car: CarId): void
  /** (a garage) car `id` brought into the bay to be looked at — resolves when it stands there. */
  preview?(id: string, onProgress?: (f: number) => void): Promise<void>
  /** (a garage) the car in the bay painted `hex` to be looked at (null: the paint it has). */
  previewPaint?(hex: string | null): void
  /** Car `id`'s upgrades changed: the car driven takes them at once. */
  onUpgrades?(id: string): void
  onSettings?(s: Settings, key: keyof Settings): void
  /** The car's damage and its mending: `fix` — mended here (a garage), what was paid. */
  repair?: { report(): RepairReport | null; cost(): number; fix?(): number }
  /** Repair kits: how many carried; one more bought (→ what happened). */
  kits?: { have(): number; buy(): string }
  /** (the menus) the GPS to the nearest garage (→ what happened). */
  gps?(): string
  /** (a garage) the camera round the car. */
  cam?: { drag(dx: number, dy: number): void; release(): void; zoom(k: number): void; view(v: GarageView): void; spin(dir: number): void; frame(f: Frame): void }
  /** A sound for a purchase. */
  chime?(): void
  /** (in a co-op session) a title and gear put on: the room told. */
  onWear?(title: string, gear: string[]): Promise<void>
  onLook?(title: string, gear: string[]): void
  /** Closed (Esc, BACK). */
  onClose(): void
}

// ------------------------------------------------------------------------------------------------- the pictures
/** A ride as the garage lists it: a car, or the motorbike (from the menus only — a garage works on cars). */
interface Ride { ride: RideId; car?: VehicleDef; name: string; line: string; blurb: string; img?: string }
/** THE GARAGE'S PICTURES (2026-11-16): each ride as the game draws it, in its factory colour — src/assets/ui/cars/<id>.jpg,
 *  640 × 360, made by scripts/harness/garageshots.mjs (run it again after a model changes). */
const RIDE_IMG = import.meta.glob('../assets/ui/cars/*.jpg', { query: '?url', import: 'default', eager: true }) as Record<string, string>
const rideImg = (id: string): string | undefined => RIDE_IMG[`../assets/ui/cars/${id}.jpg`]
/** A car's picture for a list (B's, oth/Owned.ts): in its paint once that's made (the list renders again), its factory
 *  colour till then. */
export function carPicture(id: string, hex: string | null): string | undefined { return (hex ? paintedPicture(id, hex, () => {}) : undefined) ?? rideImg(id) }
/** THE PICTURES IN YOUR PAINT (2026-12-03): each car's paint sheet (garageshots.mjs: the same view painted black over
 *  white) laid out as black + paint × (white − black), in linear light — made once per car and colour, kept as a blob's
 *  URL. Undefined till it's made (then `onReady`). */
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
function carLine(v: VehicleDef): string {
  const s = v.spec
  return `${s.drive.layout.replace('-permanent', '').replace('AWD', '4×4').replace('part-time-4WD', '4×4')} · ${Math.round(s.power.peakPower * 1.341)} hp · ${s.transmission.kind === 'auto' ? 'automatic' : 'manual'}`
}
const CAR_RIDES: Ride[] = VEHICLES.map((v): Ride => ({ ride: 'car', car: v, name: v.name, line: carLine(v), blurb: v.blurb, img: rideImg(v.id) }))
const MOTO: Ride = { ride: 'moto', name: 'Motorbike', line: '450 cm³ · ~80 hp · 5 gears', img: rideImg('moto'), blurb: 'A motocross bike: 310 mm of travel, ~180 km/h, climbs faces to 70°. Wheelies (↓ + throttle), stoppies, jumps and flips. Your car waits where you take it out.' }

/** The paint swatches: the car's FACTORY colour (null), the catalogue's, then the EVENTS' (locked till earned). */
const SWATCHES: { name: string; hex: string | null; reward?: string }[] = [{ name: 'Factory colour', hex: null }, ...PAINTS, ...EVENTS.rewards.paints.map((p) => ({ name: p.name, hex: p.hex, reward: p.id }))]
type Need = { played?: number; wins?: number; won?: string; each?: boolean }
const KINDS = EVENTS.kinds as Record<string, { name: string }>
const needText = (n: Need): string => (n.won ? `Win ${/^[aeiou]/i.test(KINDS[n.won].name) ? 'an' : 'a'} ${KINDS[n.won].name.toLowerCase()}` : n.each ? 'Win one of each: a race, a climb, a hill, a hide and a convoy' : n.wins ? `Win ${n.wins} events` : `Play ${n.played === 1 ? 'an event' : `${n.played} events`}`)

/** The DRIVING tab's settings (also SETTINGS › PLAY — the pause menu has no GARAGE since 2026-12-12). */
interface Choice<K extends keyof Settings = keyof Settings> { key: K; label: string; help: string; options: { v: Settings[K]; label: string }[] }
export const DRIVING: Choice[] = [
  { key: 'gearbox', label: 'Gearbox', help: 'Automatic shifts for you. Manual: the ▲ ▼ gear box by the speed (tap or click), or X up / Z down on a keyboard.', options: [{ v: 'auto', label: 'Automatic' }, { v: 'manual', label: 'Manual' }] },
  { key: 'aids', label: 'Driving aids', help: 'Full: cornering and traction help, smooth like GTA. Standard: ABS and traction only. Off: the raw machine.', options: [{ v: 'full', label: 'Full' }, { v: 'standard', label: 'Standard' }, { v: 'off', label: 'Off' }] },
  { key: 'offroadAssist', label: 'Off-road assist', help: 'On: more torque on steep ground, climbs up to 70°. Off: only what the real car can do.', options: [{ v: true, label: 'On' }, { v: false, label: 'Off' }] },
] as Choice[]

// ------------------------------------------------------------------------------------------------- the numbers
/** A car's numbers with upgrades `u` fitted. */
const numbers = (id: string, u: Upgrades | undefined): CarNumbers => { const d = vehicleDef(id); return numbersOf(upgradedSpec(d.spec, u), u, d.spec) }
const FULL: Upgrades = Object.fromEntries(PARTS.map((p) => [p.id, [p.levels.length - 1, p.levels.length - 1]]))
/** The bars' scales: the most any car reaches, fully upgraded (power, torque, top speed, travel; weight the heaviest). */
let MAXES: CarNumbers | null = null
function maxes(): CarNumbers {
  if (MAXES) return MAXES
  const all = VEHICLES.map((v) => numbers(v.id, FULL))
  const m = (f: (n: CarNumbers) => number) => Math.max(...all.map(f))
  return (MAXES = { ...all[0], power: m((n) => n.power), torque: m((n) => n.torque), weight: m((n) => n.weight), topSpeed: m((n) => n.topSpeed), travel: m((n) => n.travel) })
}
const TRACTION: Record<string, string> = { '0': 'Open diffs', '0.5': 'Lockers in low (4)', '1': 'Rear auto-locker', '2': 'Auto-lockers F & R', '3': 'Pro auto-lockers' }
const clamp01 = (x: number) => Math.max(0, Math.min(1, x))
const signed = (d: number, unit: string, dp = 0) => `${d > 0 ? '+' : '−'}${Math.abs(d).toFixed(dp)}${unit}`
/** The garage's numbers: each one's bar (0–1, longer is better), its value, and a change of it in a few words. */
interface Stat { k: keyof CarNumbers; label: string; fmt: (n: CarNumbers) => string; better: 1 | -1; bar: (n: CarNumbers, M: CarNumbers) => number; gain: (a: CarNumbers, b: CarNumbers) => string }
const STATS: Stat[] = [
  { k: 'power', label: 'Power', fmt: (n) => `${Math.round(n.power * 1.341)} hp`, better: 1, bar: (n, M) => n.power / M.power, gain: (a, b) => signed((b.power - a.power) * 1.341, ' hp') },
  { k: 'torque', label: 'Torque', fmt: (n) => `${Math.round(n.torque)} N·m`, better: 1, bar: (n, M) => n.torque / M.torque, gain: (a, b) => signed(b.torque - a.torque, ' N·m') },
  { k: 'accel', label: '0–60 km/h', fmt: (n) => `${n.accel.toFixed(1)} s`, better: -1, bar: (n) => 5 / n.accel, gain: (a, b) => `${signed(b.accel - a.accel, ' s', 1)} to 60` },
  { k: 'topSpeed', label: 'Top speed', fmt: (n) => `${n.topSpeed} km/h`, better: 1, bar: (n, M) => n.topSpeed / M.topSpeed, gain: (a, b) => signed(b.topSpeed - a.topSpeed, ' km/h') },
  { k: 'roadGrip', label: 'Road grip', fmt: (n) => `${Math.round(n.roadGrip * 100)} %`, better: 1, bar: (n) => (n.roadGrip - 0.6) / 0.6, gain: (a, b) => `${signed((b.roadGrip / a.roadGrip - 1) * 100, ' %')} road grip` },
  { k: 'offroad', label: 'Off-road grip', fmt: (n) => `${Math.round(n.offroad * 100)} %`, better: 1, bar: (n) => (n.offroad - 0.6) / 1.1, gain: (a, b) => `${signed((b.offroad / a.offroad - 1) * 100, ' %')} off-road grip` },
  { k: 'stop', label: 'Stop from 100', fmt: (n) => `${Math.round(n.stop)} m`, better: -1, bar: (n) => (100 - n.stop) / 70, gain: (a, b) => `${signed(b.stop - a.stop, ' m')} to stop` },
  { k: 'travel', label: 'Wheel travel', fmt: (n) => `${n.travel} cm`, better: 1, bar: (n, M) => n.travel / M.travel, gain: (a, b) => `${signed(b.travel - a.travel, ' cm')} travel` },
  { k: 'traction', label: 'Traction', fmt: (n) => TRACTION[String(n.traction)] ?? '', better: 1, bar: (n) => (n.traction + 0.5) / 3.5, gain: (_a, b) => TRACTION[String(b.traction)] ?? '' },
  { k: 'weight', label: 'Weight', fmt: (n) => `${Math.round(n.weight)} kg`, better: -1, bar: (n, M) => n.weight / M.weight, gain: (a, b) => signed(b.weight - a.weight, ' kg') },
  { k: 'range', label: 'Range', fmt: (n) => `${n.range} min`, better: 1, bar: (n) => n.range / 70, gain: (a, b) => `${signed((b.range / a.range - 1) * 100, ' %')} range` },
  { k: 'toughness', label: 'Toughness', fmt: (n) => `${Math.round(n.toughness * 100)} %`, better: 1, bar: (n) => n.toughness / 2.5, gain: (a, b) => `${signed((b.toughness / a.toughness - 1) * 100, ' %')} toughness` },
]
const stat = (k: keyof CarNumbers): Stat => STATS.find((st) => st.k === k)!
/** VEHICLE's four (the car at a glance) */
const OVERVIEW: (keyof CarNumbers)[] = ['power', 'accel', 'topSpeed', 'offroad']

/** The bars of a car's numbers (`next`: what a part would change them to). */
function statsBlock(now: CarNumbers, next: CarNumbers | null, keys: (keyof CarNumbers)[]): HTMLElement {
  const M = maxes()
  return el('div', 'gx-stats', keys.map(stat).map((st) => {
    const a = now[st.k], b = next ? next[st.k] : a
    const fa = clamp01(st.bar(now, M)), fb = clamp01(st.bar(next ?? now, M))
    const bar = el('i', 'gx-bar')
    const w = (x: number) => `${Math.max(2, x * 100).toFixed(1)}%`
    bar.style.setProperty('--w', w(Math.min(fa, fb)))
    const diff = Math.abs(b - a) > 1e-6
    if (diff) { bar.style.setProperty('--w2', w(Math.max(fa, fb))); bar.classList.add((b - a) * st.better > 0 ? 'up' : 'down') }
    const val = el('span', 'gx-val', [st.fmt(now)])
    if (diff) val.append(el('b', (b - a) * st.better > 0 ? 'up' : 'down', [` → ${st.fmt(next!)}`]))
    return el('div', 'gx-stat' + (diff ? ' gx-changed' : ''), [el('span', 'gx-lbl', [st.label]), bar, val])
  }))
}
/** (the start's three cars — StartPick.ts) a car at a glance, as VEHICLE shows it: its four bars, and its line */
export const carGlance = (id: string): HTMLElement => statsBlock(numbers(id, undefined), null, OVERVIEW)
export const carWords = (id: string): string => carLine(vehicleDef(id))

const TABS_ALL = ['Vehicle', 'Upgrade', 'Paint', 'Repair', 'Driving', 'Ranger'] as const
/** VEHICLE's quick upgrades (the user's picture): four parts */
const QUICK: Part[] = ['engine', 'suspension', 'tyres', 'utility']
type Tab = (typeof TABS_ALL)[number]

function el(tag: string, cls: string, kids: (Node | string)[] = []): HTMLElement {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  e.append(...kids)
  return e
}
/** A MOUSE hovering moves the selection — a finger's touch doesn't (its redraw would eat the tap). */
const hover = (e: Event): boolean => (e as PointerEvent).pointerType === 'mouse'
const fmtCoins = (n: number) => `${n.toLocaleString('en-US')} ◆`

export class Garage {
  readonly root = el('div', 'oh-front gx')
  private s: Settings = loadSettings()
  private tab: Tab
  private sel = 0
  /** UPGRADE's part (an index into PARTS) and level looked at */
  private part = 0
  /** VEHICLE: the ride looked at (index into rides()) — in a garage the car in the bay follows it */
  private ride = 0
  /** (a car not yours, asked to be bought — the second press buys) */
  private buyAsk = ''
  private note = ''
  private noteBad = false
  private inspect = false
  private view: GarageView = 'orbit'
  private spinDir = 0
  /** (a garage) the car being brought into the bay, and the one wanted there */
  private loading = ''
  private previewWant = ''
  private previewT = 0
  /** (the car turned by hand once: the "drag to rotate" hint goes) */
  private turned = false
  /** (a car being brought in: how far its model has come, 0–1) */
  private progress = 0
  private feats: Feats | null = null
  private readonly onResize = () => this.measure()
  private featsNote = ''
  private readonly onKey = (e: KeyboardEvent) => this.key(e)
  private readonly onKeyUp = (e: KeyboardEvent) => { if ((e.code === 'KeyA' || e.code === 'KeyD' || e.code === 'ArrowLeft' || e.code === 'ArrowRight') && this.spinDir) { this.spinDir = 0; this.h.cam?.spin(0) } }

  /** `listen`: its own key listeners — false when a menu that has its keys first (the title's) hands them on (`key`) */
  constructor(private readonly h: GarageHost, listen = true) {
    this.root.classList.add(`gx-${h.where}`)
    // (a 3D stage behind it — a garage in the world, or the menus' own room: GarageStage.ts — the car on its turntable)
    if (this.live) this.root.classList.add('gx-live')
    if (h.where === 'pause' || h.where === 'title') this.root.classList.add('oh-pause')
    // (a damaged car driven in: REPAIR first; else, in a garage, UPGRADE — the menus open on the cars)
    const rep = h.repair?.report()
    this.tab = h.where === 'shop' ? (rep && (rep.wrecked || rep.engine < 0.999 || rep.body > 0 || rep.glass || rep.wheels || rep.doors || rep.lamps) ? 'Repair' : 'Upgrade') : 'Vehicle'
    this.ride = Math.max(0, this.rides().findIndex((r) => (r.car ? r.car.id === h.current() : r.ride === (this.s.ride ?? 'car')) && (r.ride === (this.s.ride ?? 'car'))))
    document.body.append(this.root)
    // (the full-screen button steps aside from the purse — index.html, as for the menus' panels)
    document.body.classList.add('oh-panel-open')
    if (listen) { window.addEventListener('keydown', this.onKey, true); window.addEventListener('keyup', this.onKeyUp, true) }
    window.addEventListener('resize', this.onResize)
    this.bindStage()
    this.render()
    void this.loadFeats()
  }

  close(): void {
    window.removeEventListener('keydown', this.onKey, true)
    window.removeEventListener('keyup', this.onKeyUp, true)
    window.removeEventListener('resize', this.onResize)
    clearTimeout(this.previewT)
    this.h.cam?.spin(0)
    document.body.classList.remove('oh-panel-open')
    this.root.remove()
  }

  private tabs(): Tab[] { return [...TABS_ALL] }
  /** (the motorbike only from the menus — a garage works on cars; not at all while it's off — features.ts MOTO_ON) */
  private rides(): Ride[] { return this.h.where === 'shop' || !MOTO_ON ? CAR_RIDES : [...CAR_RIDES, MOTO] }
  /** The car the UPGRADE / PAINT / REPAIR tabs work on: the one driven (or the chosen one, from the title). */
  private carId(): string { return this.h.current() }
  private j(): Journal { return this.h.journal() }
  private ups(id = this.carId()): Upgrades | undefined { return this.j().upgrades?.[id] }

  // ------------------------------------------------------------------------------------------ the stage: the camera
  private stage = el('div', 'gx-stage')
  /** THE CAR SHOWN IN 3D (2026-12-04, the user — the title's garage "still the same, not a room, no rotation, no glb"):
   *  a garage in the world, or the menus' stage (GarageStage.ts: the same room, the car on its turntable) — anything
   *  with a camera to turn. Without one (the game not up yet behind the title), the car's picture. */
  private get live(): boolean { return this.h.where === 'shop' || !!this.h.cam }
  private bindStage(): void {
    if (!this.live) return
    let drag: { id: number; x: number; y: number } | null = null
    // (one finger or the mouse turns the TURNTABLE — a second finger is a pinch, not a turn)
    this.stage.addEventListener('pointerdown', (e) => {
      if (drag) { drag = null; this.h.cam?.release(); return }
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY }
      this.stage.setPointerCapture(e.pointerId)
      if (this.view !== 'orbit') this.setView('orbit', false)
    })
    this.stage.addEventListener('pointermove', (e) => {
      if (!drag || drag.id !== e.pointerId) return
      this.h.cam?.drag(e.clientX - drag.x, e.clientY - drag.y)
      drag.x = e.clientX; drag.y = e.clientY
      if (!this.turned) { this.turned = true; this.root.querySelector('.gx-rotate')?.classList.add('gone') }
    })
    const end = (e: PointerEvent) => { if (drag?.id === e.pointerId) { drag = null; this.h.cam?.release() } }
    this.stage.addEventListener('pointerup', end)
    this.stage.addEventListener('pointercancel', end)
    this.stage.addEventListener('wheel', (e) => { e.preventDefault(); this.h.cam?.zoom(e.deltaY > 0 ? 1.1 : 1 / 1.1) }, { passive: false })
    // (two fingers: pinch to zoom)
    const pts = new Map<number, { x: number; y: number }>()
    let pinch = 0
    this.stage.addEventListener('touchstart', (e) => { for (const t of e.changedTouches) pts.set(t.identifier, { x: t.clientX, y: t.clientY }); if (e.touches.length === 2) pinch = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY) }, { passive: true })
    this.stage.addEventListener('touchmove', (e) => {
      if (e.touches.length !== 2 || !pinch) return
      const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY)
      this.h.cam?.zoom(pinch / Math.max(1, d)); pinch = d
    }, { passive: true })
    this.stage.addEventListener('touchend', (e) => { for (const t of e.changedTouches) pts.delete(t.identifier); if (e.touches.length < 2) pinch = 0 }, { passive: true })
  }
  private setView(v: GarageView, draw = true): void {
    if (this.view === v) return
    this.view = v
    this.h.cam?.view(v)
    if (draw) this.render()
  }
  private setInspect(on: boolean): void {
    this.inspect = on
    this.root.classList.toggle('gx-inspecting', on)
    this.render()
  }

  // ------------------------------------------------------------------------------------------ drawing
  private scrollKept = new Map<string, [number, number]>()
  private render(): void {
    for (const e of this.root.querySelectorAll<HTMLElement>('[data-keep]')) this.scrollKept.set(`${this.tab}/${e.dataset.keep}`, [e.scrollLeft, e.scrollTop])
    this.root.classList.toggle('gx-vehicle', this.tab === 'Vehicle' && !this.inspect)
    const kids: HTMLElement[] = [this.stage]
    if (!this.live) kids.push(this.picture())
    else {
      kids.push(el('div', 'gx-rotate' + (this.turned ? ' gone' : ''), [el('span', '', [isMobileDevice() ? 'Swipe to rotate' : 'Rotate model: left-click and drag'])]))
      if (this.loading) { const bar = el('i', 'gx-bringbar'); bar.style.setProperty('--p', String(this.progress)); kids.push(el('div', 'gx-bring', [el('div', 'gx-bringin', [el('span', '', ['Bringing it in']), bar])])) }
    }
    if (this.inspect) kids.push(this.inspectBar())
    else kids.push(this.top(), this.left(), this.right(), ...(this.tab === 'Vehicle' ? [this.carousel()] : []))
    kids.push(this.hints())
    this.root.replaceChildren(...kids)
    // (each kept list where it was — AT ONCE: the strip's `scroll-behavior: smooth` would glide it there from its start;
    //  its sideways place kept too — it wasn't (2026-12-06, the user: the carousel "jiggling" at each arrow — every press
    //  the strip was rebuilt at its left end and glided back to the car: back, then forth))
    let kept = false
    for (const e of this.root.querySelectorAll<HTMLElement>('[data-keep]')) {
      const v = this.scrollKept.get(`${this.tab}/${e.dataset.keep}`)
      if (v) { e.scrollTo({ left: v[0], top: v[1], behavior: 'instant' }); if (e.classList.contains('gx-strip')) kept = true }
    }
    // THE CAROUSEL slides from where it was to the car looked at, in the middle (as far as its ends let it): one way, the
    // way pressed — at once when it's first drawn; only the strip moves (scrollIntoView moved what holds it too)
    const sel = this.root.querySelector<HTMLElement>('.gx-sel'), strip = sel?.parentElement
    if (sel && strip?.classList.contains('gx-strip')) {
      const sr = strip.getBoundingClientRect(), tr = sel.getBoundingClientRect()
      const to = Math.max(0, Math.min(strip.scrollWidth - strip.clientWidth, strip.scrollLeft + (tr.left - sr.left) - (sr.width - tr.width) / 2))
      if (Math.abs(to - strip.scrollLeft) > 0.5) strip.scrollTo({ left: to, behavior: kept ? 'smooth' : 'instant' })
    } else sel?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    this.measure()
  }
  /** WHERE THE CAR GOES: the part of the screen the panels leave free — the camera fits the car into it (GarageCam
   *  setFrame): between the left and right panels on a wide screen, between the top's and the bottom's on a tall one. */
  private measure(): void {
    if (!this.h.cam || !this.root.isConnected) return
    const W = innerWidth, H = innerHeight
    let x0 = 0, x1 = W, y0 = 0, y1 = H
    const top = this.root.querySelector('.gx-top, .gx-inspectbar')
    if (top) y0 = top.getBoundingClientRect().bottom + 6
    const foot = this.root.querySelector('.gx-hints')
    if (foot) { const r = foot.getBoundingClientRect(); if (r.height > 2) y1 = Math.min(y1, r.top - 4) }
    for (const sel of ['.gx-left', '.gx-right .gx-panel', '.gx-carousel']) {
      const e = this.root.querySelector(sel)
      if (!e) continue
      const r = e.getBoundingClientRect()
      if (r.width < 4 || r.height < 4) continue
      // (a band across the screen cuts the top or the bottom; a column, a side)
      if (r.width > W * 0.6) { if (r.top + r.height / 2 < (y0 + y1) / 2) y0 = Math.max(y0, r.bottom + 4); else y1 = Math.min(y1, r.top - 4) }
      else if (r.left + r.width / 2 < W / 2) x0 = Math.max(x0, r.right + 4)
      else x1 = Math.min(x1, r.left - 4)
    }
    // (never squeezed to nothing: at least a quarter of the screen each way, kept on it)
    if (x1 - x0 < W * 0.25) { const c = (x0 + x1) / 2; x0 = Math.max(0, c - W * 0.125); x1 = Math.min(W, x0 + W * 0.25) }
    if (y1 - y0 < H * 0.25) { const c = (y0 + y1) / 2; y0 = Math.max(0, c - H * 0.125); y1 = Math.min(H, y0 + H * 0.25) }
    const f = { x0: x0 / W, y0: y0 / H, x1: x1 / W, y1: y1 / H }
    this.h.cam.frame(f)
    // (the "drag to rotate" hint and the loading veil stand in that part)
    for (const e of this.root.querySelectorAll<HTMLElement>('.gx-rotate, .gx-bring')) {
      e.style.left = `${x0}px`; e.style.width = `${x1 - x0}px`; e.style.top = `${y0}px`; e.style.height = `${y1 - y0}px`
    }
  }

  /** (the menus) the car looked at, in the paint looked at — the garage's picture */
  private picture(): HTMLElement {
    const r = this.lookedRide(), hex = this.lookedPaint(r)
    const src = r.car && hex ? paintedPicture(r.car.id, hex, () => this.render()) ?? r.img : r.img
    const wrap = el('div', 'gx-pic')
    if (src) { const i = document.createElement('img'); i.src = src; i.alt = r.name; i.draggable = false; wrap.append(i) }
    return wrap
  }
  /** The ride the screen is about: VEHICLE's looked at, else the car driven. */
  private lookedRide(): Ride {
    const rides = this.rides()
    if (this.tab === 'Vehicle') return rides[this.ride] ?? rides[0]
    return rides.find((r) => r.car?.id === this.carId()) ?? rides[0]
  }
  /** The paint to show the car in: PAINT's swatch looked at, else its own. */
  private lookedPaint(r: Ride): string | null {
    if (!r.car) return null
    if (this.tab === 'Paint') { const p = SWATCHES[this.sel]; return p ? p.hex : null }
    return this.s.paints[r.car.id] ?? null
  }

  private top(): HTMLElement {
    const tabs = this.tabs()
    const nav = el('nav', 'gx-tabs', tabs.map((t) => {
      const b = el('button', 'gx-tab' + (t === this.tab ? ' on' : ''), [t])
      if (t === 'Upgrade' && this.affordable()) b.append(el('i', 'gx-dot'))
      b.addEventListener('click', () => this.goTab(t))
      return b
    }))
    const coins = el('div', 'gx-coins', [fmtCoins(this.j().coins)])
    return el('header', 'gx-top', [el('h2', 'gx-brand', [this.h.where === 'shop' ? 'Garage' : 'Garage']), nav, coins])
  }
  /** Is there an upgrade the purse holds for the car (the tab's dot)? */
  private affordable(): boolean {
    const u = this.ups(), c = this.j().coins
    return PARTS.some((p) => p.levels.some((l, k) => k > bought(u, p.id) && l.price <= c))
  }
  private goTab(t: Tab): void {
    if (t === this.tab) return
    const was = this.tab
    this.tab = t
    this.sel = 0
    this.note = ''
    this.buyAsk = ''
    if (t === 'Paint') { const mine = this.s.paints[this.carId()] ?? null; this.sel = Math.max(0, SWATCHES.findIndex((p) => p.hex === mine)) }
    if (t === 'Upgrade') this.sel = fitted(this.ups(), PARTS[this.part].id)
    // (leaving PAINT: the car in the bay in its own paint again; leaving VEHICLE: the car driven back in the bay)
    if (was === 'Paint') this.h.previewPaint?.(null)
    if (was === 'Vehicle') this.backToCurrent()
    if (t === 'Vehicle') this.ride = Math.max(0, this.rides().findIndex((r) => r.car?.id === this.carId()))
    this.render()
    if (t === 'Paint') this.previewSwatch()
  }

  /** THE LEFT: the car's name, its maker and year, 360° INSPECT, its numbers — with the upgrade looked at, the change. */
  private left(): HTMLElement {
    const r = this.lookedRide()
    const kids: HTMLElement[] = [el('h1', 'gx-name', [r.name])]
    if (r.car) kids.push(el('p', 'gx-sub', [`${/d/.test(r.car.year) ? `${r.car.year} · ` : ''}${r.line}${upgradedCount(this.ups(r.car.id)) ? ` · ${upgradedCount(this.ups(r.car.id))} upgraded` : ''}`]))
    else kids.push(el('p', 'gx-sub', [r.line]))
    if (this.live) {
      const b = el('button', 'gx-inspect', ['360° Inspect'])
      b.addEventListener('click', () => this.setInspect(true))
      kids.push(b, el('p', 'gx-or', ['or rotate the model']))
    }
    if (r.car) {
      const id = r.car.id, u = this.ups(id), now = numbers(id, u)
      let next: CarNumbers | null = null
      if (this.tab === 'Upgrade' && id === this.carId()) {
        const p = PARTS[this.part], k = this.sel
        if (k !== fitted(u, p.id)) next = numbers(id, { ...u, [p.id]: [k, Math.max(k, bought(u, p.id))] })
      }
      kids.push(this.statsBlock(now, next, this.tab === 'Vehicle' ? OVERVIEW : STATS.map((st) => st.k)))
    }
    return el('section', 'gx-left', kids)
  }
  private statsBlock(now: CarNumbers, next: CarNumbers | null, keys: (keyof CarNumbers)[]): HTMLElement { return statsBlock(now, next, keys) }

  /** THE RIGHT: the tab's own panel. */
  private right(): HTMLElement {
    const body = this.tab === 'Vehicle' ? this.vehiclePanel() : this.tab === 'Upgrade' ? this.upgradePanel() : this.tab === 'Paint' ? this.paintPanel() : this.tab === 'Repair' ? this.repairPanel() : this.tab === 'Driving' ? this.drivingPanel() : this.rangerPanel()
    const note = this.note ? el('p', 'gx-note' + (this.noteBad ? ' bad' : ''), [this.note]) : null
    // (VEHICLE, the car chosen: nothing on the right — the car has the room; a word to say, it alone)
    if (!body) return el('section', 'gx-right', note ? [el('div', 'gx-panel gx-slim', [note])] : [])
    if (note) body.append(note)
    return el('section', 'gx-right', [body])
  }
  private head(title: string, sub?: string): HTMLElement { return el('div', 'gx-phead', [el('h3', '', [title]), ...(sub ? [el('p', '', [sub])] : [])]) }
  private action(label: string, cls: string, go: () => void, disabled = false): HTMLElement {
    const b = el('button', 'gx-act ' + cls, [label])
    if (disabled) b.setAttribute('disabled', '')
    b.addEventListener('click', () => { if (!disabled) go() })
    return b
  }
  private say(msg: string, bad = false): void { this.note = msg; this.noteBad = bad }

  // ---------------------------------------------------------------------------------------- VEHICLE
  /** VEHICLE's right: no box of the car's name, year and story (2026-12-04 — the user: "unnecessary, it takes a lot of
   *  space" — the name is on the left, the carousel says which is chosen): only what can be done — BUY (its price), or
   *  SELECT / DRIVE THIS ONE — a slim button; the car chosen: nothing (null). A car of yours in a shop: its quick
   *  UPGRADES. */
  private vehiclePanel(): HTMLElement | null {
    const r = this.rides()[this.ride], j = this.j()
    if (r.car && owns(j, r.car.id) && this.h.where !== 'title') return this.quickPanel(r)
    const chosen = r.car ? r.car.id === this.carId() && (this.s.ride ?? 'car') === 'car' : (this.s.ride ?? 'car') === 'moto'
    const kids: HTMLElement[] = []
    if (r.car && !owns(j, r.car.id)) {
      const price = carPrice(r.car.id), asking = this.buyAsk === r.car.id
      kids.push(this.action(asking ? `Confirm · ${fmtCoins(price)}` : `Buy · ${fmtCoins(price)}`, j.coins >= price ? 'buy' : 'poor', () => this.pickRide()))
      if (j.coins < price) kids.push(el('p', 'gx-line', [`You have ${fmtCoins(j.coins)}`]))
    } else if (!chosen) kids.push(this.action(this.h.where === 'shop' ? 'Drive this one' : 'Select', 'buy', () => this.pickRide()))
    // (a car being brought in: the turntable's veil says so — not said twice)
    return kids.length ? el('div', 'gx-panel gx-slim', kids) : null
  }
  /** VEHICLE, a car that's yours (the user's picture: UPGRADES — engine, suspension, tyres, utility — its next level,
   *  its price, what it does to the numbers): the next level of each of four parts bought here in one press */
  private quickPart = 0
  private quickPanel(r: Ride): HTMLElement {
    const id = r.car!.id, u = this.ups(id), j = this.j(), driven = id === this.carId() && (this.s.ride ?? 'car') === 'car'
    const parts = QUICK.map((q) => PARTS.findIndex((p) => p.id === q))
    const pi = parts[this.quickPart % parts.length], p = PARTS[pi]
    const nav = el('nav', 'gx-qtabs', parts.map((k, i) => {
      const b = el('button', 'gx-qtab' + (k === pi ? ' on' : ''), [PARTS[k].id === 'tyres' ? 'Tires' : PARTS[k].name])
      b.addEventListener('click', () => { this.quickPart = i; this.note = ''; this.render() })
      return b
    }))
    // (the top: the best level for THIS car — a rear-drive car's utility stops at its rear locker)
    const spec = vehicleDef(id).spec, fit = fitted(u, p.id)
    let top = p.levels.length - 1
    while (top > 0 && notFor(spec, p.id, top)) top--
    const k = Math.min(top, fit + 1)
    const kids: HTMLElement[] = [el('div', 'gx-phead', [el('h3', '', ['Upgrades'])]), nav]
    if (fit >= top) kids.push(el('div', 'gx-qcard', [el('div', 'gx-qname', [p.levels[fit].name]), el('p', 'gx-qline', [top < p.levels.length - 1 ? `The most this car can take` : `${p.name} fully upgraded`])]))
    else {
      const lv = p.levels[k], price = priceOf(u, p.id, k), now = numbers(id, u), next = numbers(id, { ...u, [p.id]: [k, Math.max(k, bought(u, p.id))] })
      const gains = PART_STATS[p.id].map(stat).filter((st) => Math.abs(next[st.k] - now[st.k]) > 1e-6).slice(0, 2).map((st) => el('span', (next[st.k] - now[st.k]) * st.better > 0 ? 'up' : 'down', [st.gain(now, next)]))
      const act = this.action(price === 0 ? 'Fit · owned' : j.coins >= price ? `Upgrade · ${fmtCoins(price)}` : `Need ${fmtCoins(price - j.coins)}`, price === 0 || j.coins >= price ? 'buy gx-qbuy' : 'poor gx-qbuy', () => this.quickFit(id, pi, k))
      kids.push(el('div', 'gx-qcard', [el('div', 'gx-qtext', [el('div', 'gx-qname', [lv.name]), el('div', 'gx-qgain', gains.length ? gains : [el('span', '', [lv.line])])]), act]))
      kids.push(this.statsBlock(now, next, PART_STATS[p.id]))
    }
    if (!driven) kids.push(this.action(this.h.where === 'shop' ? 'Drive this one' : 'Select', 'alt', () => this.pickRide()))
    return el('div', 'gx-panel gx-quick', kids)
  }
  private quickFit(id: string, pi: number, k: number): void {
    const j = this.j(), p = PARTS[pi], u = this.ups(id), price = priceOf(u, p.id, k), lv = p.levels[k]
    if (price > 0 && !this.h.spend(price)) { this.say(`Not enough ◆ — ${lv.name} is ${fmtCoins(price)}, you have ${fmtCoins(j.coins)}`, true); this.render(); return }
    const mine = ((j.upgrades ??= {})[id] ??= {})
    mine[p.id] = [k, Math.max(k, bought(u, p.id))]
    this.h.keep()
    this.h.onUpgrades?.(id)
    if (price > 0) this.h.chime?.()
    this.say(price > 0 ? `${lv.name} fitted — −${fmtCoins(price)}` : `${lv.name} fitted`)
    this.render()
  }
  private carousel(): HTMLElement {
    const rides = this.rides(), j = this.j()
    const tiles = rides.map((r, i) => {
      const locked = !!r.car && !owns(j, r.car.id)
      const on = r.car ? r.car.id === this.carId() && (this.s.ride ?? 'car') === 'car' : (this.s.ride ?? 'car') === 'moto'
      const b = el('button', 'gx-tile' + (i === this.ride ? ' gx-sel' : '') + (locked ? ' locked' : ''), [])
      const src = r.car ? (this.s.paints[r.car.id] ? paintedPicture(r.car.id, this.s.paints[r.car.id], () => this.render()) ?? r.img : r.img) : r.img
      if (src) { const im = document.createElement('img'); im.src = src; im.alt = r.name; im.loading = 'lazy'; im.draggable = false; b.append(im) }
      b.append(el('span', 'gx-tname', [r.name]))
      if (on) b.append(el('span', 'gx-ttag', ['Selected']))
      else if (locked) b.append(el('span', 'gx-ttag lock', [`🔒 ${fmtCoins(carPrice(r.car!.id))}`]))
      else if (r.car && upgradedCount(this.ups(r.car.id))) b.append(el('span', 'gx-ttag own', [`${upgradedCount(this.ups(r.car.id))} upgrades`]))
      b.addEventListener('click', () => { if (this.ride === i) this.pickRide(); else this.lookRide(i) })
      return b
    })
    const prev = el('button', 'gx-arrow', ['‹']), next = el('button', 'gx-arrow', ['›'])
    prev.addEventListener('click', () => this.lookRide(Math.max(0, this.ride - 1)))
    next.addEventListener('click', () => this.lookRide(Math.min(rides.length - 1, this.ride + 1)))
    const strip = el('div', 'gx-strip', tiles)
    strip.dataset.keep = 'strip'
    return el('footer', 'gx-carousel', [prev, strip, next])
  }
  /** VEHICLE: ride `i` looked at — in a garage brought into the bay (a moment after the last key, not every tile passed). */
  private lookRide(i: number): void {
    this.ride = i
    this.buyAsk = ''
    this.note = ''
    this.render()
    const r = this.rides()[i]
    if (!this.live || !r.car) return
    this.previewWant = r.car.id
    clearTimeout(this.previewT)
    this.previewT = window.setTimeout(() => this.bringIn(), 280)
  }
  private bringIn(): void {
    const want = this.previewWant
    if (!want || this.loading || !this.h.preview) return
    this.loading = want
    this.progress = 0
    this.render()
    void this.h.preview(want, (p) => { this.progress = p; this.root.querySelector<HTMLElement>('.gx-bringbar')?.style.setProperty('--p', String(p)) }).finally(() => {
      // (the newest car wanted is the one brought in — those passed over on the way never were; the veil kept while
      //  the car is let down onto the turntable)
      if (this.previewWant && this.previewWant !== want) { this.loading = ''; this.bringIn(); return }
      // (a car asked for meanwhile — its bringIn() turned away while the veil was up — brought in now: never the old
      //  one left on the turntable)
      window.setTimeout(() => {
        if (this.loading !== want) return
        this.loading = ''
        if (this.previewWant && this.previewWant !== want && this.root.isConnected) { this.bringIn(); return }
        if (this.root.isConnected) this.render()
      }, 420)
    })
  }
  /** (leaving VEHICLE in a garage) the car driven back in the bay, if another was being looked at */
  private backToCurrent(): void {
    if (!this.live) return
    this.previewWant = this.carId()
    clearTimeout(this.previewT)
    this.bringIn()
  }
  /** VEHICLE: the ride looked at TAKEN — bought first if it isn't ours (the second press). */
  private pickRide(): void {
    const r = this.rides()[this.ride], j = this.j()
    if (r.car && !owns(j, r.car.id)) {
      const id = r.car.id, price = carPrice(id)
      if (this.buyAsk !== id) { this.buyAsk = id; this.say(`Buy the ${r.name} for ${fmtCoins(price)}? Press again to confirm.`); this.render(); return }
      this.buyAsk = ''
      if (!this.h.spend(price)) { this.say(`Not enough ◆ — ${fmtCoins(price)} needed, you have ${fmtCoins(j.coins)}`, true); this.render(); return }
      j.cars = [...(j.cars ?? []), id]
      this.h.keep()
      this.h.chime?.()
      this.say(`The ${r.name} is yours — −${fmtCoins(price)}`)
    }
    this.s.ride = r.ride
    if (r.car) this.s.car = r.car.id as CarId
    saveSettings(this.s)
    this.h.onPick?.(this.s.ride, this.s.car)
    if (!this.note) this.say(r.car ? `${r.name} selected` : 'Motorbike selected')
    this.render()
  }

  // ---------------------------------------------------------------------------------------- UPGRADE
  private upgradePanel(): HTMLElement {
    const id = this.carId(), def = vehicleDef(id), u = this.ups(id), j = this.j()
    const p = PARTS[this.part]
    const parts = el('nav', 'gx-parts', PARTS.map((q, i) => {
      const b = el('button', 'gx-part' + (i === this.part ? ' on' : ''), [q.name])
      if (fitted(u, q.id) > 0) b.append(el('i', 'gx-lv', [String(fitted(u, q.id))]))
      b.addEventListener('click', () => this.setPart(i))
      return b
    }))
    this.sel = Math.min(this.sel, p.levels.length - 1)
    const fit = fitted(u, p.id), got = bought(u, p.id)
    const list = el('div', 'gx-levels', p.levels.map((l, k) => {
      const no = notFor(def.spec, p.id, k)
      const st = k === fit ? 'Fitted' : no ? 'Not for this car' : k <= got ? 'Owned' : fmtCoins(l.price)
      const card = el('button', 'gx-level' + (k === this.sel ? ' gx-sel' : '') + (k === fit ? ' fitted' : '') + (no ? ' gx-no' : k > got && l.price > j.coins ? ' poor' : ''), [
        el('div', 'gx-lname', [l.name, el('span', 'gx-lst', [st])]),
        el('p', '', [no ?? l.line]),
      ])
      card.addEventListener('pointerenter', (ev) => { if (hover(ev) && this.sel !== k) { this.sel = k; this.render() } })
      card.addEventListener('click', () => { if (this.sel === k) this.fitLevel(); else { this.sel = k; this.note = ''; this.render() } })
      return card
    }))
    list.dataset.keep = 'levels'
    const k = this.sel, price = priceOf(u, p.id, k)
    const act = k === fit ? this.action('Fitted', 'done', () => {}, true)
      : notFor(def.spec, p.id, k) ? this.action('Not for this car', 'done', () => {}, true)
      : price === 0 ? this.action(k < fit ? 'Fit · owned' : 'Fit · owned', 'buy', () => this.fitLevel())
      : this.action(j.coins >= price ? `Upgrade · ${fmtCoins(price)}` : `Need ${fmtCoins(price - j.coins)} more`, j.coins >= price ? 'buy' : 'poor', () => this.fitLevel())
    return el('div', 'gx-panel', [this.head('Upgrades', `${def.name} · ${p.blurb}`), parts, list, act])
  }
  private setPart(i: number): void {
    this.part = (i + PARTS.length) % PARTS.length
    this.sel = fitted(this.ups(), PARTS[this.part].id)
    this.note = ''
    this.render()
  }
  /** UPGRADE: the level looked at fitted — paid for if it hasn't been bought; the car takes it at once. */
  private fitLevel(): void {
    const id = this.carId(), j = this.j(), p = PARTS[this.part], k = this.sel, u = this.ups(id)
    if (k === fitted(u, p.id) || notFor(vehicleDef(id).spec, p.id, k)) return
    const price = priceOf(u, p.id, k), lv = p.levels[k]
    if (price > 0 && !this.h.spend(price)) { this.say(`Not enough ◆ — ${lv.name} is ${fmtCoins(price)}, you have ${fmtCoins(j.coins)}. Find places, climb the towers, win events.`, true); this.render(); return }
    const all = (j.upgrades ??= {}), mine = (all[id] ??= {})
    mine[p.id] = [k, Math.max(k, bought(u, p.id))]
    this.h.keep()
    this.h.onUpgrades?.(id)
    if (price > 0) this.h.chime?.()
    this.say(price > 0 ? `${lv.name} fitted — −${fmtCoins(price)}` : `${lv.name} fitted`)
    this.render()
  }

  // ---------------------------------------------------------------------------------------- PAINT
  private paintPanel(): HTMLElement {
    const id = this.carId(), def = vehicleDef(id), mine = this.s.paints[id] ?? null, j = this.j()
    this.sel = Math.min(this.sel, SWATCHES.length - 1)
    const sw = el('div', 'gx-swatches', SWATCHES.map((p, i) => {
      const locked = !this.has(p.reward)
      const b = el('button', 'gx-swatch' + (i === this.sel ? ' gx-sel' : '') + (p.hex === mine ? ' on' : '') + (locked ? ' locked' : '') + (p.hex === null ? ' own' : ''), p.hex === null ? [el('span', '', ['Factory'])] : locked ? [el('span', '', ['Events'])] : [])
      b.style.background = p.hex ?? def.stock.paint
      b.title = p.hex === null ? `${def.paintName ?? 'Factory colour'} — the ${def.name}'s own` : p.name
      b.addEventListener('pointerenter', (ev) => { if (hover(ev) && this.sel !== i) { this.sel = i; this.note = ''; this.render(); this.previewSwatch() } })
      b.addEventListener('click', () => { if (this.sel === i) this.buyPaint(); else { this.sel = i; this.note = ''; this.render(); this.previewSwatch() } })
      return b
    }))
    sw.dataset.keep = 'swatches'
    const p = SWATCHES[this.sel], name = p.hex === null ? (def.paintName ?? 'Factory colour') : p.name
    const rw = p.reward ? EVENTS.rewards.paints.find((q) => q.id === p.reward) : null
    const price = this.paintPrice(p)
    const line = p.hex === mine ? `The ${def.name} wears it now.` : rw && !this.has(rw.id) ? `An event paint: ${needText(rw.need as Need).toLowerCase()} in co-op to earn it.${this.feats ? ` You've played ${this.feats.played}, won ${this.feats.wins}.` : this.featsNote ? ` ${this.featsNote}` : ''}` : rw ? 'Earned in the events — yours to wear for nothing.' : p.hex === null ? `The ${def.name}'s factory colour${def.paintNote ? ` — ${def.paintNote}` : ''}.` : `A respray, this car only — the others keep theirs.`
    const act = p.hex === mine ? this.action('Current paint', 'done', () => {}, true)
      : rw && !this.has(rw.id) ? this.action('Locked', 'poor', () => {}, true)
      : this.action(price ? (j.coins >= price ? `Respray · ${fmtCoins(price)}` : `Need ${fmtCoins(price - j.coins)} more`) : 'Respray · free', price && j.coins < price ? 'poor' : 'buy', () => this.buyPaint())
    return el('div', 'gx-panel', [this.head('Paint', def.name), sw, el('div', 'gx-pname', [el('i', '', []), name]), el('p', 'gx-blurb', [line]), act])
  }
  private paintPrice(p: (typeof SWATCHES)[number]): number { return p.reward ? 0 : PAINT_PRICE }
  /** (a garage) the swatch looked at, on the car in the bay */
  private previewSwatch(): void {
    const p = SWATCHES[this.sel]
    if (!p || !this.has(p.reward)) { this.h.previewPaint?.(null); return }
    this.h.previewPaint?.(p.hex ?? vehicleDef(this.carId()).stock.paint)
  }
  private buyPaint(): void {
    const id = this.carId(), p = SWATCHES[this.sel], mine = this.s.paints[id] ?? null, j = this.j()
    if (!p || p.hex === mine || !this.has(p.reward)) return
    const price = this.paintPrice(p)
    if (price > 0 && !this.h.spend(price)) { this.say(`Not enough ◆ — a respray is ${fmtCoins(price)}, you have ${fmtCoins(j.coins)}`, true); this.render(); return }
    if (p.hex === null) delete this.s.paints[id]
    else this.s.paints[id] = p.hex
    saveSettings(this.s)
    this.h.onSettings?.(this.s, 'paints')
    if (price) this.h.chime?.()
    this.say(price ? `Resprayed ${p.hex === null ? 'in its factory colour' : p.name} — −${fmtCoins(price)}` : `${p.name} on`)
    this.render()
  }
  private has(reward: string | undefined): boolean { return !reward || !!this.feats?.unlocked.includes(reward) }

  // ---------------------------------------------------------------------------------------- REPAIR
  private repairActions(): { label: string; cls: string; go: () => void; off?: boolean }[] {
    const r = this.h.repair, rep = r?.report() ?? null, j = this.j(), out: { label: string; cls: string; go: () => void; off?: boolean }[] = []
    const damaged = !!rep && (rep.wrecked || rep.engine < 0.999 || rep.body > 0 || rep.glass + rep.lamps + rep.wheels + rep.doors > 0)
    if (this.h.where === 'shop' && r?.fix) {
      const cost = r.cost()
      out.push(damaged ? { label: cost > j.coins ? `Repair · ${fmtCoins(j.coins)} (all you have)` : `Repair · ${fmtCoins(cost)}`, cls: 'buy', go: () => this.doRepair() } : { label: 'Nothing to repair', cls: 'done', go: () => {}, off: true })
    } else if (this.h.gps) out.push({ label: 'GPS to the nearest garage', cls: 'buy', go: () => { this.say(this.h.gps!()); this.render() } })
    // (kits SOLD AT A GARAGE only — 2026-12-12, the user: "we can easily press ESC, go to the garage and buy a repair kit"; Hank
    //  sells them too — main.ts hankCard)
    if (this.h.kits && this.h.where === 'shop') {
      const n = this.h.kits.have()
      out.push(n >= KIT.carry ? { label: `Repair kits · ${n} / ${KIT.carry}`, cls: 'done', go: () => {}, off: true } : { label: `Buy a repair kit · ${fmtCoins(KIT.price)} (${n} / ${KIT.carry})`, cls: j.coins >= KIT.price ? 'buy alt' : 'poor', go: () => { this.say(this.h.kits!.buy()); this.render() } })
    }
    return out
  }
  private repairPanel(): HTMLElement {
    const rep = this.h.repair?.report() ?? null, def = vehicleDef(this.carId())
    const kids: HTMLElement[] = [this.head('Repair', def.name)]
    if (!rep) kids.push(el('p', 'gx-blurb', [this.h.where === 'title' ? 'Your car is mended at a garage — the yellow circles by the repair shops, on the map — or by Hank: call him from the wheel when no garage is near, he comes in the wrecker. Repair kits are sold at a garage and by Hank; one carried mends the car anywhere.' : 'Car damage is off (SETTINGS › PLAY).']))
    else {
      const rows: [string, string, number][] = [
        ['Engine', rep.wrecked ? 'Burnt out' : `${Math.round(rep.engine * 100)} %`, rep.wrecked ? 0 : rep.engine],
        ['Body', rep.body <= 0 ? 'Straight' : rep.body < 0.15 ? 'Dented' : rep.body < 0.5 ? 'Badly dented' : 'Crushed', Math.max(0, 1 - rep.body / 0.8)],
        ['Windows', rep.glass ? `${rep.glass} broken` : 'Whole', rep.glass ? 0.4 : 1],
        ['Lamps', rep.lamps ? `${rep.lamps} broken` : 'Whole', rep.lamps ? 0.5 : 1],
        ['Wheels', rep.wheels ? `${rep.wheels} damaged` : 'True', rep.wheels ? 0.3 : 1],
        ['Doors', rep.doors ? `${rep.doors} torn off` : 'On', rep.doors ? 0.3 : 1],
      ]
      kids.push(el('div', 'gx-repair', rows.map(([l, v, k]) => { const bar = el('i', 'gx-bar' + (k < 0.6 ? ' down' : '')); bar.style.setProperty('--w', `${Math.max(3, k * 100)}%`); return el('div', 'gx-stat', [el('span', 'gx-lbl', [l]), bar, el('span', 'gx-val', [v])]) })))
      if (this.h.where !== 'shop') kids.push(el('p', 'gx-blurb', ['A garage mends it — the yellow circle by any repair shop —, or Hank: call him from the wheel when no garage is near. A repair kit carried mends it anywhere (the wheel › KIT).']))
    }
    const acts = this.repairActions()
    this.sel = Math.min(this.sel, Math.max(0, acts.length - 1))
    acts.forEach((a, i) => { const b = this.action(a.label, a.cls + (i === this.sel ? ' gx-focus' : ''), a.go, a.off); kids.push(b) })
    return el('div', 'gx-panel', kids)
  }
  private doRepair(): void {
    const r = this.h.repair
    if (!r?.fix) return
    const paid = r.fix()
    this.h.chime?.()
    this.say(paid > 0 ? `Repaired — −${fmtCoins(paid)}` : 'Repaired')
    this.render()
  }

  // ---------------------------------------------------------------------------------------- DRIVING
  private drivingPanel(): HTMLElement {
    this.sel = Math.min(this.sel, DRIVING.length - 1)
    const rows = DRIVING.map((c, i) => {
      const cur = Math.max(0, c.options.findIndex((o) => o.v === this.s[c.key]))
      const l = el('button', 'gx-arrowbtn', ['‹']), r = el('button', 'gx-arrowbtn', ['›'])
      l.addEventListener('click', (e) => { e.stopPropagation(); this.sel = i; this.change(c, -1) })
      r.addEventListener('click', (e) => { e.stopPropagation(); this.sel = i; this.change(c, 1) })
      const row = el('div', 'gx-row' + (i === this.sel ? ' gx-sel' : ''), [el('span', '', [c.label]), el('span', 'gx-rval', [l, el('b', '', [c.options[cur].label]), r])])
      row.addEventListener('pointerenter', (ev) => { if (hover(ev) && this.sel !== i) { this.sel = i; this.render() } })
      row.addEventListener('click', () => { this.sel = i; this.change(c, 1) })
      return row
    })
    return el('div', 'gx-panel', [this.head('Driving', 'Every car'), el('div', 'gx-rows', rows), el('p', 'gx-blurb', [DRIVING[this.sel].help])])
  }
  private change(c: Choice, d: number): void {
    const cur = Math.max(0, c.options.findIndex((o) => o.v === this.s[c.key]))
    const next = c.options[(cur + d + c.options.length) % c.options.length]
    ;(this.s as unknown as Record<string, unknown>)[c.key] = next.v
    saveSettings(this.s)
    this.h.onSettings?.(this.s, c.key)
    this.render()
  }

  // ---------------------------------------------------------------------------------------- RANGER
  /** WHAT THE EVENTS HAVE EARNED (the server's — docs/events/REWARDS.md); null: not known. */
  private async loadFeats(): Promise<void> {
    try {
      await accountSlot()
      const a = loadAccount()
      if (!a) { this.featsNote = 'Play co-op once (CO-OP on the title screen) and what you earn in its events is kept here.'; return }
      this.feats = await myRewards(a)
      this.featsNote = ''
    } catch { this.featsNote = 'The server can’t be reached — what you have earned will show when it can.' }
    if (this.root.isConnected) this.render()
  }
  private rangerPanel(): HTMLElement {
    const titles = EVENTS.rewards.titles, gear = EVENTS.rewards.gear, f = this.feats, worn = f?.title ?? ''
    const n = titles.length + gear.length + 1
    this.sel = Math.min(this.sel, n - 1)
    const on = (id: string) => !!f?.gear.includes(id)
    const row = (i: number, label: string, val: string, cls: string) => {
      const b = el('button', 'gx-row' + (this.sel === i ? ' gx-sel' : '') + cls, [el('span', '', [label]), el('span', 'gx-rval', [el('b', '', [val])])])
      b.addEventListener('pointerenter', (ev) => { if (hover(ev) && this.sel !== i) { this.sel = i; this.render() } })
      b.addEventListener('click', () => { this.sel = i; this.pickRanger(i) })
      return b
    }
    const rows = el('div', 'gx-rows', [
      row(0, 'No title', worn === '' ? 'Worn' : '', ''),
      ...titles.map((t, k) => row(k + 1, t.name, worn === t.id ? 'Worn' : this.has(t.id) ? 'Yours' : 'Locked', this.has(t.id) ? '' : ' locked')),
      ...gear.map((g, k) => row(titles.length + 1 + k, g.name, on(g.id) ? 'On' : this.has(g.id) ? 'Off' : 'Locked', (this.has(g.id) ? '' : ' locked') + (k === 0 ? ' gap' : ''))),
    ])
    rows.dataset.keep = 'ranger'
    const t = this.sel > 0 && this.sel <= titles.length ? titles[this.sel - 1] : null
    const gr = this.sel > titles.length ? gear[this.sel - titles.length - 1] : null
    const help = gr ? (this.has(gr.id) ? `Yours. Enter: ${on(gr.id) ? 'take it off your car' : 'put it on your car'} — whichever car you drive, and the others see it.` : `${needText(gr.need as Need)} to earn it.`) : t ? (this.has(t.id) ? 'Yours. Enter: wear it by your name — on your name tag and in the pause menu’s ONLINE.' : `${needText(t.need as Need)} to earn it.`) : 'Events in co-op — a race, a hill climb, king of the hill, hide & seek, a convoy, a drop race — earn titles, paints and gear for your car, kept with your account.'
    return el('div', 'gx-panel', [this.head('Ranger', f ? `Events played ${f.played} · won ${f.wins}` : undefined), rows, el('p', 'gx-blurb', [help]), ...(this.featsNote ? [el('p', 'gx-line', [this.featsNote])] : [])])
  }
  private pickRanger(i: number): void {
    const titles = EVENTS.rewards.titles
    if (i <= titles.length) this.pickTitle(i)
    else this.pickGear(i - titles.length - 1)
  }
  private wear(title: string, gear: string[]): void {
    const done = this.h.onWear ? this.h.onWear(title, gear).then(() => ({ ...this.feats!, title, gear })) : (async () => { const a = loadAccount(); if (!a) throw new Error('no account'); return putLook(a, title, gear) })()
    void done.then((f) => { this.feats = f; this.featsNote = ''; this.h.onLook?.(f.title, f.gear) }, (e) => { this.featsNote = e instanceof Error ? e.message : 'Not now' }).then(() => { if (this.root.isConnected) this.render() })
  }
  private pickGear(k: number): void {
    const g = EVENTS.rewards.gear[k]
    if (!g || !this.feats || !this.has(g.id)) return
    const now = this.feats.gear
    this.wear(this.feats.title, now.includes(g.id) ? now.filter((x) => x !== g.id) : [...now, g.id])
  }
  private pickTitle(i: number): void {
    const id = i === 0 ? '' : EVENTS.rewards.titles[i - 1].id
    if (!this.feats || !this.has(id || undefined)) return
    this.wear(id, this.feats.gear)
  }

  // ---------------------------------------------------------------------------------------- INSPECT, the hints
  private inspectBar(): HTMLElement {
    const views = el('nav', 'gx-views', GARAGE_VIEWS.map((v) => {
      const b = el('button', 'gx-view' + (v === this.view ? ' on' : ''), [v === 'orbit' ? '360°' : v])
      b.addEventListener('click', () => this.setView(v))
      return b
    }))
    const back = el('button', 'gx-act buy gx-back', ['Back'])
    back.addEventListener('click', () => this.setInspect(false))
    return el('div', 'gx-inspectbar', [el('h1', 'gx-name', [this.lookedRide().name]), views, back])
  }
  private hints(): HTMLElement {
    const shop = this.h.where === 'shop', live = this.live
    const keys: [string, string][] = this.inspect
      ? [['Drag · A D', 'Turn'], ['Wheel', 'Zoom'], ['C', 'View'], ['F · Esc', 'Back']]
      : [...(live ? [['A D', 'Rotate'] as [string, string]] : []), ...(this.tab === 'Vehicle' ? [['Q E', 'Carousel'] as [string, string], ['Tab', 'Tabs'] as [string, string]] : [['Q E', 'Tabs'] as [string, string], ['↑ ↓ ← →', 'Choose'] as [string, string]]), ['Enter', this.tab === 'Upgrade' ? 'Upgrade' : this.tab === 'Paint' ? 'Respray' : 'Select'], ...(live ? [['F', 'Inspect'] as [string, string]] : []), ['Esc', shop ? 'Leave' : 'Back']]
    const bar = el('div', 'gx-hints', keys.map(([k, d]) => {
      const act = d === 'Leave' || d === 'Back' || d === 'Inspect' || d === 'View' || d === 'Tabs'
      const b = el('button', 'gx-hint' + (act ? ' act' : ''), [el('kbd', '', [k]), d])
      b.addEventListener('click', () => {
        if (d === 'Leave' || d === 'Back') { if (this.inspect) this.setInspect(false); else this.h.onClose() }
        else if (d === 'Inspect') this.setInspect(true)
        else if (d === 'View') this.cycleView()
        else if (d === 'Tabs') this.stepTab(1)
      })
      return b
    }))
    return bar
  }
  private cycleView(): void { this.setView(GARAGE_VIEWS[(GARAGE_VIEWS.indexOf(this.view) + 1) % GARAGE_VIEWS.length]) }
  private stepTab(d: number): void { const t = this.tabs(); this.goTab(t[(t.indexOf(this.tab) + d + t.length) % t.length]) }

  // ---------------------------------------------------------------------------------------- the keys
  key(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey || e.code === 'F3' || e.code === 'F11' || e.code === 'F12') return
    e.stopImmediatePropagation()
    const c = e.code, shop = this.live
    const done = () => { e.preventDefault() }
    if (c === 'Escape' || c === 'Backspace') { done(); if (this.inspect) this.setInspect(false); else this.h.onClose(); return }
    // (the car turned: A / D held — in a garage; in the menus they move the selection)
    if (shop && (c === 'KeyA' || c === 'KeyD')) { done(); if (!e.repeat) { this.spinDir = c === 'KeyA' ? -1 : 1; this.setView('orbit', false); this.h.cam?.spin(this.spinDir) } return }
    if (shop && c === 'KeyF' && !e.repeat) { done(); this.setInspect(!this.inspect); return }
    if (shop && (c === 'KeyC' || c === 'KeyV') && !e.repeat) { done(); this.cycleView(); return }
    if (shop && (c === 'Equal' || c === 'NumpadAdd' || c === 'Minus' || c === 'NumpadSubtract')) { done(); this.h.cam?.zoom(c === 'Equal' || c === 'NumpadAdd' ? 1 / 1.15 : 1.15); return }
    if (this.inspect) { if (c === 'ArrowLeft' || c === 'ArrowRight') { done(); this.setView('orbit', false); this.h.cam?.drag(c === 'ArrowLeft' ? -40 : 40, 0) } return }
    // (Q E: on VEHICLE the cars along the bottom, as the user's picture has it — elsewhere the tabs; Tab the tabs)
    if ((c === 'KeyQ' || c === 'KeyE') && this.tab === 'Vehicle') { done(); this.lookRide(Math.max(0, Math.min(this.rides().length - 1, this.ride + (c === 'KeyQ' ? -1 : 1)))); return }
    if ((c === 'KeyQ' || c === 'KeyE' || c === 'Tab') && !e.repeat) { done(); this.stepTab(c === 'KeyQ' || (c === 'Tab' && e.shiftKey) ? -1 : 1); return }
    const up = c === 'ArrowUp' || c === 'KeyW', dn = c === 'ArrowDown' || c === 'KeyS', lf = c === 'ArrowLeft' || (!shop && c === 'KeyA'), rt = c === 'ArrowRight' || (!shop && c === 'KeyD')
    const ok = c === 'Enter' || c === 'Space' || c === 'NumpadEnter'
    if (!(up || dn || lf || rt || ok)) return
    done()
    const t = this.tab
    if (t === 'Vehicle') {
      const n = this.rides().length
      if (lf || up) this.lookRide(Math.max(0, this.ride - 1))
      else if (rt || dn) this.lookRide(Math.min(n - 1, this.ride + 1))
      else if (ok && !e.repeat) this.pickRide()
      return
    }
    if (t === 'Upgrade') {
      if (lf) return this.setPart(this.part - 1)
      if (rt) return this.setPart(this.part + 1)
      const n = PARTS[this.part].levels.length
      if (up) this.sel = (this.sel + n - 1) % n
      else if (dn) this.sel = (this.sel + 1) % n
      else if (ok && !e.repeat) return this.fitLevel()
      this.note = ''
      return this.render()
    }
    if (t === 'Paint') {
      const n = SWATCHES.length, cols = Math.max(1, Math.round((this.root.querySelector('.gx-swatches')?.clientWidth ?? 300) / 46))
      if (ok) { if (!e.repeat) this.buyPaint(); return }
      this.sel = Math.max(0, Math.min(n - 1, this.sel + (rt ? 1 : lf ? -1 : dn ? cols : -cols)))
      this.note = ''
      this.render()
      this.previewSwatch()
      return
    }
    if (t === 'Repair') {
      const acts = this.repairActions()
      if (up || lf) this.sel = Math.max(0, this.sel - 1)
      else if (dn || rt) this.sel = Math.min(acts.length - 1, this.sel + 1)
      else if (ok && !e.repeat) { const a = acts[this.sel]; if (a && !a.off) a.go(); return }
      return this.render()
    }
    if (t === 'Driving') {
      if (up) this.sel = (this.sel + DRIVING.length - 1) % DRIVING.length
      else if (dn) this.sel = (this.sel + 1) % DRIVING.length
      else return this.change(DRIVING[this.sel], lf ? -1 : 1)
      return this.render()
    }
    // Ranger
    const n = EVENTS.rewards.titles.length + EVENTS.rewards.gear.length + 1
    if (up) this.sel = (this.sel + n - 1) % n
    else if (dn) this.sel = (this.sel + 1) % n
    else if (ok && !e.repeat) return this.pickRanger(this.sel)
    this.render()
  }

  /** (the harness) where the screen stands */
  get state(): { tab: Tab; sel: number; part: Part; ride: string; inspect: boolean; view: GarageView; note: string } {
    return { tab: this.tab, sel: this.sel, part: PARTS[this.part].id, ride: this.rides()[this.ride]?.car?.id ?? 'moto', inspect: this.inspect, view: this.view, note: this.note }
  }
  /** (the harness) a tab, a part, a level — as the keys would */
  go(tab: Tab, part?: Part, sel?: number): void {
    this.goTab(tab)
    if (part) this.setPart(PARTS.findIndex((p) => p.id === part))
    if (sel !== undefined) { this.sel = sel; this.render(); if (this.tab === 'Paint') this.previewSwatch() }
  }
  press(code: string): void { this.key(new KeyboardEvent('keydown', { code })) }
}

export { partDef }
