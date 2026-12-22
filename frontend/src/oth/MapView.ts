import * as GFX from './gfx'
import { MARSH_NAME, MARSH_POLY } from './lakeland'
import type { Camp } from '../save'
import { SECRET } from './Wardens'
import { playTurn } from './breath'
import { type Chart, type ClaimMark, claimTag, drawClaim, drawOutPlace, drawPin, drawPlane, drawPaths, drawPlace, drawRoads, drawRoute, drawTracks, ICON, label, onMap, ROUTE, wardenBig } from './Chart'
import type { Landmarks } from './Landmarks'
import type { Landmark, MapMeta } from './MapData'
import { fmtDist, fmtTime, type Guide, type Waypoint } from './Nav'
import type { WorldId } from './World'
import type { Regions } from './Regions'
import { MapFog } from './MapFog'
import { urlParams } from '../devtools'
/** (Greywater Marsh's middle — where the map names it) */
const MARSH_MID: [number, number] = [MARSH_POLY.reduce((a, p) => a + p[0], 0) / MARSH_POLY.length, 2150]   // (its north: Windy Gap Tower stands in its middle)

/**
 * THE MAP and THE COMPASS (2026-10-27, the user: "add those" — OTH's map with its highlighted places; 2026-11-03, the
 * user: "like GTA 5 — mark a destination on the map and it shows the fastest route like Google Maps"):
 *
 * Tab (or the MAP button) opens the CHART (Chart.ts) with the tracks (rock-crawling routes dashed), the bridges, every
 * LANDMARK (its icon and name once discovered, a "?" until then), your camp and the car as an arrow. (The pass to
 * the desert and the desert's tab went with the desert, 2026-11-18.)
 *   click / tap   set the WAYPOINT there (on a place: that place); on the waypoint: clear it; on a TOWER whose region
 *                 is unlocked: MARK or TELEPORT (the only places to teleport to — 2026-12-15)
 *   drag          move the chart · wheel, pinch, + / −: zoom (about the pointer, in to 100 m across) · Z: the whole map
 *                 ⇄ 500 m round you
 * It opens ON YOU, zoomed in (2 km across the first time, then as you left it); the places' icons are sized in screen
 * pixels — not by the chart's size: a phone's small map had them 9 px across — and grow as you zoom in.
 *   right-click, Delete: clear the waypoint · Tab / Esc: close
 * The ROUTE (Nav.ts: the fastest way, along the tracks) is drawn violet, off-road legs dashed; the foot says how far and
 * The COMPASS (always on, top centre): the heading's letters and ticks, the landmarks ahead (within 2.5 km, ±80°) — a
 * "?" for the ones not found yet — the waypoint (violet ◆), and the waypoint's distance (else the
 * nearest place's). It redraws ten times a second (DOM, no canvas); the open map five times.
 */
export interface MapViewOptions {
  world: WorldId
  lm: Landmarks
  meta: MapMeta
  chart: Chart
  guide: Guide
  camera: GFX.Camera
  carPos: () => GFX.Vector3
  carHeading: () => number
  /** Your own camp in this world. */
  myCamp: () => Camp | null
  /** PerfMarks.ts (F9): the spots where the frame rate fell — red ✕ with their fps (empty when the tool is off) */
  perfMarks?: () => readonly { world: string; cx: number; cz: number; fps: number; kind: string }[]
  /** (co-op) the other players in this world */
  others?: () => readonly Other[]
  /** (co-op) THE OTHERS' MARKS (2026-12-16 — "all co-op users can mark it and see the marked place and direction"):
   *  each player's own waypoint, in their colour — on the map, the compass; ours never replaced by them */
  marks?: () => readonly { sid: number; x: number; z: number; colour: string; name: string }[]
  /** OUR mark set or cleared on the map by the player (co-op: told to the others) */
  onMark?: (w: Waypoint | null) => void
  /** (co-op) the land claimed in this world */
  claims?: () => readonly ClaimMark[]
  /** THE REGIONS (Regions.ts): the fog over those still locked, the burn as one opens */
  regions?: Regions
  /** FLYING (Plane.ts — PLANE.md §6): the plane's track (x, z pairs) and the GPS's way through the air — straight to the
   *  waypoint, onto a strip's centre line when it's a strip; null: not flying */
  flight?: () => { track: readonly number[]; path: readonly [number, number][] | null } | null
  /** TELEPORT (2026-12-14; TO THE TOWERS ONLY since 2026-12-15 — the user: "it must be only to the tower, not anywhere:
   *  once a tower is unlocked you can teleport to that tower only"): a click on the tower of a region that shows
   *  unlocked (co-op: the host's, the map being the host's) asks MARK or TELEPORT — there now: null when done, else
   *  why not */
  teleport?: (tower: Landmark) => string | null
  /** YOUR PLANE where it stands (not while you fly it — then you're the arrow): marked over the fog */
  plane?: () => { x: number; z: number; heading: number } | null
}

/** FLYING on the map: the track flown (amber, thin) and the way on (violet, dashed — the GPS's colour). */
function drawFlight(g: CanvasRenderingContext2D, track: readonly number[], path: readonly [number, number][] | null, P: (x: number, z: number) => [number, number], k: number): void {
  g.save()
  g.lineCap = 'round'; g.lineJoin = 'round'
  if (track.length >= 4) {
    g.strokeStyle = 'rgba(245,166,35,0.85)'; g.lineWidth = 2 * k
    g.beginPath()
    for (let i = 0; i < track.length; i += 2) { const [x, y] = P(track[i], track[i + 1]); if (i) g.lineTo(x, y); else g.moveTo(x, y) }
    g.stroke()
  }
  if (path && path.length >= 2) {
    g.strokeStyle = '#8a4fd8'; g.lineWidth = 3 * k; g.setLineDash([9 * k, 6 * k])
    g.beginPath()
    path.forEach(([px, pz], i) => { const [x, y] = P(px, pz); if (i) g.lineTo(x, y); else g.moveTo(x, y) })
    g.stroke()
  }
  g.restore()
}

/** HOW FAR IN the map zooms (the view's half width, m — 150 until 2026-12-15: "to click a tower it must be big, that
 *  means it can be zoomed a lot"), and what it opens at the first time */
const ZOOM_IN = 50, OPEN_V = 1000
const TP = '#f5a623'
/** A TOWER YOU CAN TELEPORT TO: the game's amber, a ring round it — told from every other place at a glance. */
function drawTeleport(g: CanvasRenderingContext2D, x: number, y: number, k: number): void {
  const r = 10.5 * k
  g.strokeStyle = 'rgba(245,166,35,0.55)'; g.lineWidth = 2.2 * k
  g.beginPath(); g.arc(x, y, r + 4.2 * k, 0, Math.PI * 2); g.stroke()
  g.fillStyle = TP
  g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill()
  g.strokeStyle = '#1a1208'; g.lineWidth = 1.8 * k; g.stroke()
  g.fillStyle = '#1a1208'
  g.font = `${Math.round(13 * k)}px system-ui`
  g.textAlign = 'center'; g.textBaseline = 'middle'
  g.fillText(ICON.tower, x, y + 0.5 * k)
}

/** (co-op) another player: where, which way, their colour, their name. */
export interface Other { x: number; z: number; heading: number; colour: string; name: string }


export class MapView {
  private readonly root: HTMLDivElement
  /** the marks (route, places, players …): on top, and the one the pointer works on */
  private readonly canvas: HTMLCanvasElement
  private readonly ctx: CanvasRenderingContext2D
  /** THE THREE LAYERS (2026-11-29): the chart under; the fog's volume (MapFog — drawn every frame while the map is
   *  open: it moves) over it; the marks on top. No WebGL2: the flat fog drawn on the chart, as before. */
  private readonly under: HTMLCanvasElement
  private readonly uctx: CanvasRenderingContext2D
  private readonly stack: HTMLDivElement
  private fog: MapFog | null | undefined = undefined
  /** THE MAP'S SIZE on the page (css px): a square on a desk; ON A PHONE THE SCREEN'S WIDTH (2026-12-15 — the user: "make
   *  the map fill the width on phone": it was a 309 px square in the middle of an 851 px screen), inside the notch's safe
   *  area. The view keeps ONE scale: `v` is its half WIDTH (m), its half height v × ch / cw (`vz`). */
  private cw = 0
  private ch = 0
  private size(): void {
    const touch = document.body.classList.contains('touch')
    const h = Math.max(220, Math.round(Math.min(innerWidth * 0.94, innerHeight - (touch ? 84 : 132))))
    let w = h
    // (`?mapwide=0`: the square it was — the A/B of its cost)
    if (touch && urlParams().get('mapwide') !== '0') {
      const cs = getComputedStyle(document.documentElement), side = Math.max(parseFloat(cs.getPropertyValue('--oth-sal')) || 0, parseFloat(cs.getPropertyValue('--oth-sar')) || 0)
      w = Math.max(h, Math.round(innerWidth - 2 * Math.max(innerWidth * 0.03, side + 6)))
    }
    this.cw = w; this.ch = h
  }
  /** the view's half height (m) */
  private vz(v: number): number { if (!this.cw) this.size(); return (v * this.ch) / this.cw }
  private readonly info: HTMLDivElement
  private readonly foot: HTMLDivElement
  private readonly clearBtn: HTMLButtonElement
  private open = false
  /** The world shown, and its view (centre, half width — m). */
  private readonly tab: WorldId
  private readonly views = new Map<WorldId, { cx: number; cz: number; v: number }>()
  private readonly compass: HTMLDivElement
  private readonly strip: HTMLDivElement
  private readonly marks = new Map<number, HTMLDivElement>()
  private readonly ticks: HTMLDivElement[] = []
  private readonly wpMark: HTMLDivElement
  /** (co-op) the others' marks on the compass, by player */
  private readonly otherMarks = new Map<number, HTMLDivElement>()
  private readonly near: HTMLDivElement
  private compassT = 0
  private drawT = 0
  private readonly dir = new GFX.Vector3()
  private readonly off = new AbortController()

  /** Off the page (another world gets its own map: main.ts). */
  dispose(): void {
    this.off.abort()
    document.body.classList.remove('oth-map-open')
    this.root.remove()
    this.compass.remove()
  }

  constructor(private readonly o: MapViewOptions) {
    this.tab = o.world
    const sig = { signal: this.off.signal }
    this.root = document.createElement('div')
    this.root.className = 'oth-map'
    // the bar: the places found, zoom
    const bar = document.createElement('div')
    bar.className = 'oth-map-bar'
    this.info = document.createElement('div')
    this.info.className = 'oth-map-info'
    const zoom = document.createElement('div')
    zoom.className = 'oth-map-zoom'
    for (const [t, k] of [['−', 1.6], ['+', 1 / 1.6]] as const) {
      const b = document.createElement('button')
      b.textContent = t
      b.addEventListener('click', () => this.zoomBy(k), sig)
      zoom.appendChild(b)
    }
    // CLOSE (2026-12-09 — the user, on the phone: "no option to close the map when it's opened"): Tab / Esc on a
    // keyboard; a touch screen had nothing — the round minimap button that opens it lies under it
    const close = document.createElement('button')
    close.className = 'oth-map-close'
    close.textContent = '✕'
    close.title = 'Close (M)'
    close.setAttribute('aria-label', 'Close the map')
    close.addEventListener('click', () => { if (this.open) this.toggle() }, sig)
    bar.append(this.info, zoom, close)
    this.canvas = document.createElement('canvas')
    this.ctx = this.canvas.getContext('2d')!
    this.under = document.createElement('canvas')
    this.under.className = 'oth-map-under'
    this.uctx = this.under.getContext('2d', { alpha: false })!
    this.stack = document.createElement('div')
    this.stack.className = 'oth-map-stack'
    this.stack.append(this.under, this.canvas)
    // the foot: the route, CLEAR
    const foot = document.createElement('div')
    foot.className = 'oth-map-foot'
    this.foot = document.createElement('div')
    this.foot.className = 'oth-map-route'
    this.clearBtn = document.createElement('button')
    this.clearBtn.textContent = 'Clear'
    this.clearBtn.addEventListener('click', () => this.setWaypoint(null), sig)
    foot.append(this.foot, this.clearBtn)
    const hint = document.createElement('div')
    hint.className = 'oth-map-hint'
    hint.textContent = 'Click: mark · an amber tower: teleport · drag: move · wheel / Z: zoom · right-click / Del: clear · M: close'
    this.root.append(bar, this.stack, foot, hint)
    document.body.appendChild(this.root)
    this.pointer(sig)
    // (no button of its own: the round map button shows the minimap, and tapping that opens this — main.ts)
    window.addEventListener('keydown', (e) => {
      // (M — 2026-12-17, the user: the map on M, not Tab; never while typing, nor opened under the pause menu)
      if (e.code === 'KeyM' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && !e.repeat && (e.target as HTMLElement | null)?.tagName !== 'INPUT' && (this.open || !document.querySelector('.oh-front'))) { e.preventDefault(); this.toggle() }
      if (!this.open) return
      if (e.code === 'KeyZ') this.zoomToggle()
      if (e.code === 'Delete' || e.code === 'Backspace') this.setWaypoint(null)
      // (Esc closes the map and nothing else: the pause menu's listener must not see it)
      if (e.code === 'Escape') { e.stopImmediatePropagation(); this.toggle() }
    }, sig)
    // the compass: a strip of ticks / letters every 15° and a marker per landmark, laid out by bearing each update
    this.compass = document.createElement('div')
    this.compass.className = 'oth-compass'
    this.strip = document.createElement('div')
    this.strip.className = 'oth-compass-strip'
    this.compass.appendChild(this.strip)
    const LET: Record<number, string> = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' }
    for (let a = 0; a < 360; a += 15) {
      const t = document.createElement('div')
      t.className = LET[a] ? 'oth-tick oth-tick-l' : 'oth-tick'
      t.textContent = LET[a] ?? '·'
      t.dataset.a = String(a)
      this.strip.appendChild(t)
      this.ticks.push(t)
    }
    for (const l of o.lm.list) {
      const m = document.createElement('div')
      m.className = 'oth-mark'
      this.strip.appendChild(m)
      this.marks.set(l.id, m)
    }
    this.wpMark = document.createElement('div')
    this.wpMark.className = 'oth-mark oth-mark-wp'
    this.wpMark.textContent = '◆'
    this.strip.append(this.wpMark)
    this.near = document.createElement('div')
    this.near.className = 'oth-compass-near'
    this.compass.appendChild(this.near)
    document.body.appendChild(this.compass)
  }

  get isOpen(): boolean { return this.open }

  /** A REGION UNLOCKED (Climb.ts → main.ts): the map opened on it, zoomed to show all of it, its fog burning away
   *  (Regions.reveal — drawn every frame while it plays) under a banner with its name and what it paid. */
  revealRegion(name: string, x: number, z: number, v: number, pay: string): void {
    const V = this.view(this.tab)
    // (all of it in view: `v` its half extent — on a phone's wide map the HEIGHT is what must hold it)
    this.size()
    V.cx = x; V.cz = z; V.v = (v * this.cw) / this.ch
    this.clampView(this.tab)
    if (!this.open) this.toggle(true)
    this.banner?.remove()
    const b = (this.banner = document.createElement('div'))
    b.className = 'oth-map-unlock'
    b.innerHTML = `<b>${esc(name)}</b><span>Region unlocked</span><em>${esc(pay)}</em>`
    this.root.appendChild(b)
    setTimeout(() => { if (this.banner === b) { b.classList.add('out'); setTimeout(() => b.remove(), 600) } }, 5200)
    this.draw()
  }
  private banner: HTMLDivElement | null = null

  /** `held`: opened on a view already set (a region burning open) — else ON YOU, at the zoom it was left at */
  toggle(held = false, asIs = false): void {
    this.open = !this.open
    this.pick?.remove(); this.pick = null
    if (this.open) this.size()
    if (this.open && !held) {
      const V = this.view(this.tab), p = this.o.carPos()
      V.cx = p.x; V.cz = p.z
      this.clampView(this.tab)
    }
    this.root.classList.toggle('on', this.open)
    // (the HUD under it hidden — index.html)
    document.body.classList.toggle('oth-map-open', this.open)
    if (this.open) {
      // (NOT PAINTED TO THE END HERE since 2026-12-22 — opened in a slow machine's first seconds that was one 4.5 s freeze:
      //  it fills in while it's open, a bigger slice a frame — `update`)
      if (!asIs) this.draw(); else this.drawT = 9   // (nor drawn: it's up for its layers alone)
    }
  }

  /** the chart being painted by turns */
  private painting: Chart | null = null
  /** Per frame: the chart painted a slice at a time, the compass (10 Hz), the open map (5 Hz). */
  update(dt: number): void {
    // (in play by turns with the other work behind it — breath.ts; the box's own part first: the minimap shows it. While it
    //  loads, here: 5 ms a frame)
    const c = this.o.chart
    if (!c.farGo) c.step(5)
    else if (!c.done && this.painting !== c) { this.painting = c; void (async () => { while (!c.done) { await playTurn(!c.ready || this.open); c.step(this.open ? 24 : 3) } })() }
    // (a region burning open: every frame)
    const burning = this.o.regions?.reveal != null
    // (a burn: 30 times a second — every frame cost a slow phone a third of its rate, and 30 reads as smooth)
    if (this.open && (this.drawT -= dt) <= 0) { this.drawT = burning ? 1 / 30 : 0.2; this.draw() }
    // (the fog's volume: every frame — it drifts)
    if (this.open && this.fog && this.o.regions && this.cw) {
      const V = this.view(this.tab)
      this.fog.render(this.o.regions, V.cx, V.cz, V.v, this.o.regions.half, this.cw, this.ch, performance.now() / 1000)
    }
    if ((this.compassT -= dt) > 0) return
    this.compassT = 0.1
    this.o.camera.getWorldDirection(this.dir)
    const head = (Math.atan2(this.dir.x, -this.dir.z) * 180) / Math.PI // (0 = north = −z, 90 = east = +x)
    const W = 420, span = 160 // (the strip shows ±80°)
    const at = (bearing: number) => { let d = bearing - head; d = ((d + 540) % 360) - 180; return Math.abs(d) <= span / 2 ? W / 2 + (d / span) * W : null }
    // (2026-11-12: each marker's style written only when it changes — 500 more places (the Wardens' ruins, Wardens.ts)
    //  had the compass rewrite ~600 elements' styles ten times a second: ~0.07 ms a frame)
    const place = (el: HTMLElement, x: number | null) => {
      const v = x === null ? 'none' : x.toFixed(0)
      if (el.dataset.at === v) return
      el.dataset.at = v
      el.style.display = x === null ? 'none' : ''
      if (x !== null) el.style.transform = `translateX(${v}px)`
    }
    for (const t of this.ticks) place(t, at(Number(t.dataset.a)))
    const p = this.o.carPos(), lm = this.o.lm
    const bearing = (x: number, z: number) => (Math.atan2(x - p.x, -(z - p.z)) * 180) / Math.PI
    let best: { l: Landmark; d: number } | null = null
    for (const l of lm.list) {
      const m = this.marks.get(l.id)
      if (!m) continue
      // (the Wardens' ruins — hundreds of them — on the strip within 1.2 km; the other places within 2.5)
      // (a SECRET — a sunken court, a sealed vault: not on the strip until found)
      const d = Math.hypot(l.x - p.x, l.z - p.z), x = d < (l.kind === 'warden' ? 1200 : 2500) && (!SECRET.has(l.style ?? '') || lm.found.has(l.id)) && !lm.hidden(l) ? at(bearing(l.x, l.z)) : null
      place(m, x)
      if (x === null) continue
      // (a region's tower and a repair shop are known from the start — on the map by name: here too)
      const found = lm.found.has(l.id) || (l.kind === 'shop' || l.kind === 'fuel') || !!this.o.regions?.ofTower(l.id), txt = found ? ICON[l.kind] : '?'
      if (m.textContent !== txt) { m.textContent = txt; m.classList.toggle('found', found) }
      if (!best || d < best.d) best = { l, d }
    }
    // (co-op) the others' marks on the strip: a ◆ in each one's colour, the way to it
    const seen = new Set<number>()
    for (const m of this.o.marks?.() ?? []) {
      seen.add(m.sid)
      let el = this.otherMarks.get(m.sid)
      if (!el) { el = document.createElement('div'); el.className = 'oth-mark oth-mark-wp'; el.textContent = '◆'; this.strip.append(el); this.otherMarks.set(m.sid, el) }
      if (el.style.color !== m.colour) { el.style.color = m.colour; el.title = `${m.name}'s mark` }
      place(el, at(bearing(m.x, m.z)))
    }
    for (const [sid, el] of this.otherMarks) if (!seen.has(sid)) { el.remove(); this.otherMarks.delete(sid) }
    // the waypoint: its marker, and its distance in place of the nearest place's
    const gd = this.o.guide, w = gd.waypoint
    place(this.wpMark, w ? at(bearing(w.x, w.z)) : null)
    if (w) this.near.innerHTML = `<b>◆</b> ${esc(w.name)} · ${fmtDist(gd.remaining)}`
    else this.near.textContent = best ? `${lm.found.has(best.l.id) || (best.l.kind === 'shop' || best.l.kind === 'fuel') || this.o.regions?.ofTower(best.l.id) ? best.l.name : '? Unexplored'} · ${fmtDist(best.d)}` : ''
  }

  // ------------------------------------------------------------------------------------------------- the map
  private half(_id: WorldId): number {
    return -this.o.meta.inner.origin
  }

  /** How far the map can be moved and zoomed out (m from the middle): the chart's own half — or, where a world has
   *  land beyond its box (the valley's outland, 2026-11-11), that land's. */
  private reach(id: WorldId): number {
    return Math.max(this.half(id), this.o.meta.outland?.play ?? 0)
  }

  private view(id: WorldId): { cx: number; cz: number; v: number } {
    let v = this.views.get(id)
    if (!v) this.views.set(id, (v = { cx: 0, cz: 0, v: Math.min(OPEN_V, this.half(id)) }))
    return v
  }

  private clampView(id: WorldId): void {
    const V = this.view(id), H = this.reach(id)
    // (zoomed right out the country fills the WIDTH — on a phone's wide map a band of it, moved up and down: never
    //  bars of nothing at its sides, which the whole of it in the height left over 60 % of the screen)
    V.v = Math.max(ZOOM_IN, Math.min(H, V.v))
    const vz = this.vz(V.v)
    V.cx = Math.max(-H + V.v, Math.min(H - V.v, V.cx))
    V.cz = Math.max(-H + vz, Math.min(H - vz, V.cz))
  }

  /** Zoom by k (< 1 in) about the canvas point (px, py) — its centre by default. */
  private zoomBy(k: number, px?: number, py?: number): void {
    const V = this.view(this.tab)
    const [wx, wz] = px === undefined ? [V.cx, V.cz] : this.unproject(px, py!)
    const v = Math.max(ZOOM_IN, Math.min(this.reach(this.tab), V.v * k)), f = v / V.v
    V.cx = wx - (wx - V.cx) * f
    V.cz = wz - (wz - V.cz) * f
    V.v = v
    this.clampView(this.tab)
    this.draw()
  }

  /** Z: the whole map (its width — a phone's wide map: the band round you) ⇄ 500 m round you. */
  private zoomToggle(): void {
    const V = this.view(this.tab), H = this.reach(this.tab)
    if (V.v >= H * 0.98) {
      const p = this.o.carPos()
      V.v = 500
      V.cx = p.x; V.cz = p.z
    } else { V.v = H; V.cx = 0; V.cz = this.cw > this.ch ? this.o.carPos().z : 0 }
    this.clampView(this.tab)
    this.draw()
  }

  /** (the harnesses — `__oth.mapAt`) where a spot of the world is on the screen (client px), and the view's half width */
  clientOf(x: number, z: number): { x: number; y: number; v: number } {
    const V = this.view(this.tab), r = this.canvas.getBoundingClientRect()
    const m = r.width / (2 * V.v)
    return { x: r.left + r.width / 2 + (x - V.cx) * m, y: r.top + r.height / 2 + (z - V.cz) * m, v: V.v }
  }

  private unproject(px: number, py: number): [number, number] {
    const V = this.view(this.tab), c = this.canvas, m = (2 * V.v) / c.width
    return [V.cx + (px - c.width / 2) * m, V.cz + (py - c.height / 2) * m]
  }

  private pointer(sig: { signal: AbortSignal }): void {
    const c = this.canvas
    let down: { x: number; y: number; cx: number; cz: number; moved: boolean } | null = null
    // (TWO FINGERS — 2026-12-15: a phone had the + / − buttons alone: the pinch zooms about its middle, and moves with it)
    const pts = new Map<number, { x: number; y: number }>()
    let pinch: { d: number; mx: number; my: number } | null = null
    const two = () => { const [a, b] = [...pts.values()]; return { d: Math.max(8, Math.hypot(a.x - b.x, a.y - b.y)), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 } }
    const dpr = () => c.width / c.clientWidth
    c.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY })
      c.setPointerCapture(e.pointerId)
      if (pts.size === 2) { pinch = two(); if (down) down.moved = true; this.pick?.remove(); this.pick = null; return }
      if (pts.size > 2) return
      const V = this.view(this.tab)
      down = { x: e.clientX, y: e.clientY, cx: V.cx, cz: V.cz, moved: false }
    }, sig)
    c.addEventListener('pointermove', (e) => {
      const q = pts.get(e.pointerId)
      if (q) { q.x = e.clientX; q.y = e.clientY }
      if (pinch && pts.size >= 2) {
        const n = two(), r = c.getBoundingClientRect(), V = this.view(this.tab), mpp = (2 * V.v) / c.clientWidth
        V.cx -= (n.mx - pinch.mx) * mpp; V.cz -= (n.my - pinch.my) * mpp
        this.zoomBy(pinch.d / n.d, (n.mx - r.left) * dpr(), (n.my - r.top) * dpr())
        pinch = n
        return
      }
      if (!down) return
      const dx = e.clientX - down.x, dy = e.clientY - down.y
      if (!down.moved && Math.hypot(dx, dy) < 6) return
      down.moved = true
      c.style.cursor = 'grabbing'
      const V = this.view(this.tab), mpp = (2 * V.v) / c.clientWidth
      V.cx = down.cx - dx * mpp
      V.cz = down.cz - dy * mpp
      this.clampView(this.tab)
      this.draw()
    }, sig)
    const lift = (e: PointerEvent): boolean => {
      pts.delete(e.pointerId)
      if (!pinch) return false
      // (one finger left: it drags on from where it is — never a click)
      pinch = null
      const [rest] = [...pts.values()], V = this.view(this.tab)
      down = rest ? { x: rest.x, y: rest.y, cx: V.cx, cz: V.cz, moved: true } : null
      return true
    }
    c.addEventListener('pointerup', (e) => {
      if (lift(e)) return
      const d = down
      if (!pts.size) down = null
      c.style.cursor = ''
      if (!d || d.moved || pts.size) return
      const r = c.getBoundingClientRect()
      this.clickAt((e.clientX - r.left) * dpr(), (e.clientY - r.top) * dpr())
    }, sig)
    c.addEventListener('pointercancel', (e) => { if (!lift(e) && !pts.size) down = null }, sig)
    c.addEventListener('wheel', (e) => {
      e.preventDefault()
      const r = c.getBoundingClientRect()
      this.zoomBy(e.deltaY > 0 ? 1.25 : 0.8, (e.clientX - r.left) * dpr(), (e.clientY - r.top) * dpr())
    }, { ...sig, passive: false })
    c.addEventListener('contextmenu', (e) => { e.preventDefault(); this.setWaypoint(null) }, sig)
  }

  /** The world's meta, places and their found set. */
  private shown(): { meta: MapMeta; places: Landmark[]; found: Set<number> } {
    return { meta: this.o.meta, places: this.o.lm.list, found: this.o.lm.found }
  }

  /** THE MARKS' SIZE (canvas px a unit — a place's disc is 9 of them): by the SCREEN's pixels, not the chart's (it was
   *  S / 640: on a phone held sideways, a 300 px map, a place was 9 px across and its click 6 px round it), bigger under
   *  a finger, and GROWING AS THE MAP IS ZOOMED IN — by the pixels a metre gets: × 0.75 with the whole country on a
   *  small map (600 places on it), × 1 at 0.15 px a metre, × 1.9 from 0.9 px a metre. `names`: the labels' — they grow
   *  less (× 1.3 at most: a name twice the size ran off a phone's map). */
  private markK(names = false): number {
    const d = this.cw ? this.canvas.width / this.cw : 1
    const u = Math.log(this.ppm() / 0.15), z = u >= 0 ? 1 + 0.9 * Math.min(1, u / Math.log(6)) : 1 - 0.25 * Math.min(1, -u / Math.log(5))
    return d * (document.body.classList.contains('touch') ? 1.3 : 1.15) * (names ? Math.min(1.3, z) : z)
  }
  /** the screen's pixels a metre of ground gets */
  private ppm(): number { return (this.cw || 600) / (2 * this.view(this.tab).v) }
  /** the tower of a region that shows unlocked: one to teleport to */
  private teleports(l: Landmark): boolean {
    const R = this.o.regions, r = this.o.teleport && R ? R.ofTower(l.id) : null
    return !!r && R!.unlocked.has(r.id)
  }
  /** a place's size on the map, of markK's units (a small ruin smaller, a tower bigger — one to teleport to the biggest) */
  private sizeOf(l: Landmark): number { return l.kind === 'warden' && !wardenBig(l) ? 0.72 : this.teleports(l) ? 1.5 : this.o.regions?.ofTower(l.id) ? 1.3 : 1 }

  /** A click on the chart: on the waypoint → clear it; on a place → that (a tower to teleport to: MARK or TELEPORT);
   *  anywhere else → a waypoint there. THE PLACE: the nearest whose disc — or the 16 px round it, 24 under a finger —
   *  holds the click; a tower to teleport to wins over a ruin beside it. */
  private clickAt(px: number, py: number): void {
    if (this.pick) { this.pick.remove(); this.pick = null; return }   // (a click away from the choice: it goes)
    const s = this.shown()
    const V = this.view(this.tab), W = this.canvas.width, Hc = this.canvas.height, k = this.markK(), d = W / this.cw, m = W / (2 * V.v)
    const P = (x: number, z: number): [number, number] => [W / 2 + (x - V.cx) * m, Hc / 2 + (z - V.cz) * m]
    const w = this.o.guide.waypoint
    if (w && w.world === this.tab) { const [a, b] = P(w.x, w.z); if (Math.hypot(a - px, b - 15 * k - py) < 16 * k) { this.setWaypoint(null); return } }
    const R = this.o.regions, reach = (document.body.classList.contains('touch') ? 24 : 16) * d
    let best: Landmark | null = null, bs = 1
    for (const l of s.places) {
      const found = s.found.has(l.id) || !!R?.ofTower(l.id) || l.kind === 'shop' || l.kind === 'fuel'
      if (!onMap(l, found) || this.o.lm.hidden(l)) continue
      const [a, b] = P(l.x, l.z), tp = this.teleports(l)
      const sc = Math.hypot(a - px, b - py) / Math.max(reach, 11 * k * this.sizeOf(l)) * (tp ? 0.6 : 1)
      if (sc < bs) { bs = sc; best = l }
    }
    if (best) {
      const found = s.found.has(best.id) || !!R?.ofTower(best.id) || best.kind === 'shop' || best.kind === 'fuel'
      const wp = { world: this.tab, x: best.x, z: best.z, name: found ? best.name : 'Unexplored place' }
      if (this.teleports(best)) this.ask(wp, best); else this.setWaypoint(wp)
      return
    }
    const [x, z] = this.unproject(px, py)
    this.setWaypoint({ world: this.tab, x, z, name: 'Waypoint' })
  }
  /** MARK / TELEPORT by a click on a tower you can teleport to */
  private pick: HTMLDivElement | null = null
  private ask(wp: Waypoint, tower: Landmark): void {
    this.pick?.remove()
    const d = this.canvas.width / this.cw, touch = document.body.classList.contains('touch'), box = document.createElement('div')
    box.className = 'oth-map-pick'
    // (BESIDE the tower's icon, never on it: to its right, else its left, else over it, else under — a phone's map is 300 px)
    const V = this.view(this.tab), CW = this.cw, CH = this.ch, m = CW / (2 * V.v), tx = CW / 2 + (tower.x - V.cx) * m, ty = CH / 2 + (tower.z - V.cz) * m
    const rad = (15 * this.markK() * this.sizeOf(tower)) / d + 6, bw = touch ? 178 : 168, bh = touch ? 122 : 100
    const fit = (v: number, size: number, C: number) => Math.max(2, Math.min(C - size - 2, v))
    const [bx, by] = tx + rad + bw <= CW ? [tx + rad, fit(ty - bh / 2, bh, CH)] : tx - rad - bw >= 0 ? [tx - rad - bw, fit(ty - bh / 2, bh, CH)] : ty - rad - bh >= -12 || ty + rad + bh > CH ? [fit(tx - bw / 2, bw, CW), fit(ty - rad - bh, bh, CH)] : [fit(tx - bw / 2, bw, CW), ty + rad]
    box.style.cssText = `position:absolute;z-index:5;left:${Math.round(bx)}px;top:${Math.round(by)}px;width:${bw - 8}px;display:flex;flex-direction:column;gap:2px;background:rgba(14,14,14,0.94);border-left:3px solid #f5a623;padding:4px;font:600 ${touch ? 16 : 14}px/1 'Oswald','Bebas Neue',sans-serif;text-transform:uppercase;letter-spacing:0.06em`
    const head = document.createElement('div')
    head.textContent = tower.name
    head.style.cssText = 'padding:5px 10px 4px;color:#f5a623;font-size:12px;letter-spacing:0.12em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis'
    box.append(head)
    const btn = (t: string, fn: () => void) => {
      const b = document.createElement('button')
      b.textContent = t
      b.style.cssText = `all:unset;cursor:pointer;padding:${touch ? 13 : 9}px 14px;color:#f2ebe0;background:rgba(255,255,255,0.06)`
      b.addEventListener('pointerenter', () => { b.style.background = '#f5a623'; b.style.color = '#111' })
      b.addEventListener('pointerleave', () => { b.style.background = 'rgba(255,255,255,0.06)'; b.style.color = '#f2ebe0' })
      b.addEventListener('pointerdown', (e) => e.stopPropagation())
      b.addEventListener('click', (e) => { e.stopPropagation(); box.remove(); this.pick = null; fn() })
      box.append(b)
    }
    btn('◆ Mark', () => this.setWaypoint(wp))
    btn('➜ Teleport', () => {
      const why = this.o.teleport!(tower)
      if (why === null) { if (this.open) this.toggle() } else this.note(why)
    })
    box.addEventListener('pointerdown', (e) => e.stopPropagation())
    this.stack.append(box)
    this.pick = box
  }
  /** a line over the map a moment */
  private note(t: string): void {
    const n = document.createElement('div')
    n.textContent = t
    n.style.cssText = "position:absolute;z-index:6;left:50%;top:12px;transform:translateX(-50%);background:rgba(14,14,14,0.94);color:#f5a623;padding:8px 14px;font:600 14px/1 'Oswald',sans-serif;text-transform:uppercase;letter-spacing:0.05em;pointer-events:none"
    this.stack.append(n)
    setTimeout(() => n.remove(), 2600)
  }

  private setWaypoint(w: Waypoint | null): void {
    this.o.guide.set(w, this.o.carPos())
    this.o.onMark?.(w)
    this.draw()
  }

  private draw(): void {
    if (!this.open) return
    // (the bar, the foot and the hint round it — no hint on a phone)
    this.size()
    const dpr = Math.min(devicePixelRatio, 2), S = Math.round(this.cw * dpr), SH = Math.round(this.ch * dpr)
    if (this.canvas.width !== S || this.canvas.height !== SH) {
      this.canvas.width = this.under.width = S
      this.canvas.height = this.under.height = SH
      this.stack.style.width = `${this.cw}px`; this.stack.style.height = `${this.ch}px`
    }
    // (the fog's volume, made the first time there's fog to draw — MapFog; null: no WebGL2, the flat fog)
    if (this.fog === undefined && this.o.regions) {
      this.fog = urlParams().get('mapfog') === '0' ? null : MapFog.make(document.body.classList.contains('touch'))
      if (this.fog) { this.fog.canvas.className = 'oth-map-fog'; this.stack.insertBefore(this.fog.canvas, this.canvas) }
    }
    // (k: the strokes' unit, by the map's short side — a square's side, as it was)
    const k = SH / 640, mk = this.markK(), nk = this.markK(true)
    // (the chart and its ways: the layer under the fog)
    let g = this.uctx
    const V = this.view(this.tab), half = this.half(this.tab)
    this.clampView(this.tab)
    // (one scale both ways: px a metre; the view's half height in metres)
    const m = S / (2 * V.v), vz = (V.v * SH) / S
    const P = (x: number, z: number): [number, number] => [S / 2 + (x - V.cx) * m, SH / 2 + (z - V.cz) * m]
    // (an image laid over ±h metres of the world, the view's part of it drawn)
    const lay = (img: CanvasImageSource, size: number, h: number) => g.drawImage(img, ((V.cx - V.v + h) / (2 * h)) * size, ((V.cz - vz + h) / (2 * h)) * size, (V.v / h) * size, (vz / h) * size, 0, 0, S, SH)
    // the ground: the world's chart
    g.fillStyle = '#e6d6b8'
    g.fillRect(0, 0, S, SH)
    const src: HTMLCanvasElement = this.o.chart.canvas
    // (the outland's chart under the box's: its relief and snow)
    const far = this.o.chart.far
    if (far && this.o.chart.farReady) {
      g.imageSmoothingEnabled = true
      lay(far, far.width, this.o.chart.farHalf)
    }
    if (src) {
      g.imageSmoothingEnabled = true
      lay(src, src.width, half)
    }
    const s = this.shown()
    const gd = this.o.guide, w = gd.waypoint
    // (the towers to teleport to: drawn over every other mark — your parked car's, a friend's — under your own arrow alone:
    //  at a tower's foot they lay on its icon and hid it)
    let teleTowers: (() => void) | null = null
    if (s) {
      // (the ways' strokes: as they were — and zoomed far in, never thinner than the road on the ground: 5 m)
      const zoomK = Math.max(0.55, 1 + 0.8 * (1 - V.v / half), (2.5 * S) / (2 * V.v) / (1.9 * k))
      const R = this.o.regions
      // (only the roads in view — padded by 10 px of ground: zoomed out, a stroke is many metres wide — and none lying
      //  wholly under the fog: Regions.lineOpen)
      const pad = (10 * 2 * V.v) / S, shown = R ? R.lineOpen.bind(R) : undefined
      drawRoads(g, s.meta, P, 1.9 * k * zoomK, { x0: V.cx - V.v - pad, z0: V.cz - V.v - pad, x1: V.cx + V.v + pad, z1: V.cz + V.v + pad }, shown)
      drawPaths(g, s.meta, P, 1.1 * k * zoomK, { x0: V.cx - V.v, z0: V.cz - V.v, x1: V.cx + V.v, z1: V.cz + V.v }, shown)
      drawTracks(g, s.meta, P, 1.6 * k * zoomK, { x0: V.cx - V.v, z0: V.cz - V.v, x1: V.cx + V.v, z1: V.cz + V.v }, shown)
      const ms = s.meta.mud?.marsh
      if (ms && (!R || R.open(ms.x, ms.z))) { const [mx, my] = P(ms.x, ms.z); label(g, 'The Bog', mx, my, '#4a3423', Math.round(12 * k), true) }
      // (GREYWATER MARSH — the rainy clay country with its dead trees, lakeland.ts: named over its middle once it's open)
      if (s.meta.outland) { const [cx, cz] = MARSH_MID; if (!R || R.open(cx, cz)) { const [mx, my] = P(cx, cz); label(g, MARSH_NAME.toUpperCase(), mx, my, '#3b2418', Math.round(15 * k), true) } }
      // THE FOG over the regions still locked (Regions.ts — the whole country's, R.half), burnt back from a tower as
      // its region opens
      if (R && !this.fog?.ready) {
        const fog = R.fogCanvas()
        g.imageSmoothingEnabled = true
        lay(fog, fog.width, R.half)
      }
      // (the marks: the layer over the fog)
      g = this.ctx
      g.clearRect(0, 0, S, SH)
      if (R && this.fog) { const V2 = this.view(this.tab); this.fog.render(R, V2.cx, V2.cz, V2.v, R.half, this.cw, this.ch, performance.now() / 1000) }
      // the route: from the car on — flying, the plane's own track and its way through the air instead
      const fl = this.o.flight?.()
      if (fl) drawFlight(g, fl.track, fl.path, P, k * zoomK)
      else if (gd.route) drawRoute(g, gd.route.pts, gd.route.off, P, 3.2 * k * zoomK, gd.route.seg, gd.route.pos())
      // the places (under fog: none but the towers — a region burning open: each popped in as the ring passes it)
      const R2 = this.o.regions, rv = R2?.reveal, ring = R2?.ring() ?? null
      // (the towers LAST, over the ruins and lookouts beside them — the ones to teleport to over all: zoomed out, the
      //  valley's places lie on one another, and a tower is what's clicked; far out on a small map — under 0.045 px a
      //  metre — only the towers, the garages and the pumps are named)
      const wide = this.ppm() < 0.045
      const put = (pass: number) => { for (const l of s.places) {
        const tower = !!R2?.ofTower(l.id), shop = l.kind === 'shop' || l.kind === 'fuel'
        if ((tower ? (this.teleports(l) ? 2 : 1) : 0) !== pass) continue
        const [x, y] = P(l.x, l.z)
        const found = s.found.has(l.id) || tower || shop
        if (!onMap(l, found) || this.o.lm.hidden(l)) continue
        let pop = 1
        if (rv && ring !== null && R2!.of(l.x, l.z).id === rv.id && !tower) {
          const t = R2!.towerAt(R2!.list[rv.id]), d = Math.hypot(l.x - t.x, l.z - t.z)
          if (d > ring) continue
          const u = Math.min(1, (ring - d) / 140)
          pop = u < 1 ? 1 + 0.6 * Math.sin(u * Math.PI) * (1 - u * 0.4) : 1
        }
        // (a small ruin: a smaller disc, its name only when the map is zoomed in — the big ones as every other place)
        const small = l.kind === 'warden' && !wardenBig(l), tp = pass === 2, sz = this.sizeOf(l) * pop
        if (tp) drawTeleport(g, x, y, mk * sz); else drawPlace(g, l, found, x, y, mk * sz)
        if (found && (!small || V.v < 2200) && (!wide || tower || shop)) label(g, l.name, x, y + (tp ? 15 : 10) * mk * sz + (small ? 6 : 7.5) * nk, tp ? '#3a2000' : '#3a2414', Math.round((small ? 9 : tp ? 12 : 10.5) * nk), false)
      } }
      put(0)
      // the outland's places and its great peaks (always named: they are what there is to drive out to)
      // (under the fog: not shown — 2026-12-02, the whole country locked)
      for (const q of s.meta.outland?.places ?? []) {
        if (R2 && !R2.open(q.x, q.z)) continue
        const [x, y] = P(q.x, q.z)
        drawOutPlace(g, q.kind, x, y, mk)
        if (!wide || q.kind === 'worldtree') label(g, q.name, x, y + 10 * mk + 7.5 * nk, q.kind === 'worldtree' ? '#234d19' : '#3a2414', Math.round((q.kind === 'worldtree' ? 12.5 : 10.5) * nk), false)
      }
      put(1)
      teleTowers = () => put(2)
      if (V.v < 5200) for (const pk of (s.meta.outland?.peaks ?? []).slice(1, 9)) {
        if (!pk.name || (R2 && !R2.open(pk.x, pk.z))) continue
        const [x, y] = P(pk.x, pk.z)
        label(g, `▲ ${pk.name} ${Math.round(pk.h)} m`, x, y, '#4a4038', Math.round(10 * k), true)
      }
      // the camp (the spawn), your own
      const [sx, sy] = P(s.meta.spawn.x, s.meta.spawn.z)
      label(g, '⛺ Camp', sx, sy, '#3a2414', Math.round(10.5 * nk), false)
      const mine = this.o.myCamp()
      if (mine) { const [cx, cy] = P(mine.x, mine.z); label(g, '⛺ Your camp', cx, cy, '#5a2a14', Math.round(10.5 * nk), false) }
    }
    // the FPS DROPS marked (PerfMarks.ts): a red ✕, its fps beside it (a stall: '!')
    for (const m of this.o.perfMarks?.() ?? []) {
      if (m.world !== this.tab) continue
      const [mx, my] = P(m.cx, m.cz), r = 5 * k
      g.strokeStyle = '#d0201a'; g.lineWidth = 2.5 * k
      g.beginPath(); g.moveTo(mx - r, my - r); g.lineTo(mx + r, my + r); g.moveTo(mx + r, my - r); g.lineTo(mx - r, my + r); g.stroke()
      label(g, (m.kind === 'hitch' ? '! ' : '') + m.fps, mx + 8 * k, my - 8 * k, '#d0201a', Math.round(10 * k), false)
    }
    // YOUR PLANE where it stands (over the fog — you'll want to find it)
    const pl = this.o.plane?.()
    if (pl) { const [px, py] = P(pl.x, pl.z); drawPlane(g, px, py, mk * 1.1, -pl.heading); label(g, 'Your plane', px, py + 13 * mk + 8 * nk, '#16120d', Math.round(10.5 * nk), false) }
    // the waypoint
    if (w?.world === this.tab) {
      const [wx, wy] = P(w.x, w.z)
      drawPin(g, wx, wy, mk)
    }
    // (co-op) the others' marks: a pin each in its player's colour, whose it is over it
    for (const m of this.o.marks?.() ?? []) {
      const [mx, my] = P(m.x, m.z)
      drawPin(g, mx, my, mk * 0.9, m.colour)
      label(g, `${m.name}'s mark`, mx, my - 26 * mk, m.colour, Math.round(10.5 * nk), false)
    }
    // (co-op) the land claimed: each circle in its owner's colour, its flag, whose it is
    for (const c of this.o.claims?.() ?? []) {
      const [cx, cy] = P(c.x, c.z), [ex] = P(c.x + c.r, c.z)
      drawClaim(g, cx, cy, Math.max(10 * k, ex - cx), c.colour, k * 1.35, c.mine)
      claimTag(g, c.name, cx, cy - 13 * k * 1.35 - 4 * k, c.colour, k)
    }
    // (co-op) the other players: an arrow in their colour, their name under it
    for (const o of this.o.others?.() ?? []) {
      const [ox, oy] = P(o.x, o.z)
      g.save(); g.translate(ox, oy); g.rotate(-o.heading)
      g.fillStyle = o.colour; g.strokeStyle = '#fff'; g.lineWidth = 2 * mk
      // (a weapon lying in a ruin — Weapons.ts Pickups.marks: a diamond; a player: an arrow)
      if ((o as { site?: boolean }).site) { g.beginPath(); g.moveTo(0, -8 * mk); g.lineTo(7 * mk, 0); g.lineTo(0, 8 * mk); g.lineTo(-7 * mk, 0); g.closePath(); g.fill(); g.stroke() }
      else { g.beginPath(); g.moveTo(0, -10 * mk); g.lineTo(6.5 * mk, 7 * mk); g.lineTo(0, 3.5 * mk); g.lineTo(-6.5 * mk, 7 * mk); g.closePath(); g.fill(); g.stroke() }
      g.restore()
      label(g, o.name, ox, oy + 9 * mk + 8 * nk, '#16120d', Math.round(11 * nk), false)
    }
    teleTowers?.()
    // the car
    {
      const p = this.o.carPos(), [px, py] = P(p.x, p.z), h = this.o.carHeading()
      g.save(); g.translate(px, py); g.rotate(-h)
      g.fillStyle = '#e8492b'; g.strokeStyle = '#fff'; g.lineWidth = 2 * mk
      g.beginPath(); g.moveTo(0, -11 * mk); g.lineTo(7 * mk, 8 * mk); g.lineTo(0, 4 * mk); g.lineTo(-7 * mk, 8 * mk); g.closePath(); g.fill(); g.stroke()
      g.restore()
    }
    // the bar and the foot
    const found = s ? s.places.filter((l) => s.found.has(l.id)).length : 0
    const R3 = this.o.regions
    this.info.textContent = s ? `${found} / ${s.places.length} places found${R3 ? ` · ${R3.unlocked.size} / ${R3.list.length} regions` : ''}` : ''
    this.clearBtn.style.display = w ? '' : 'none'
    this.foot.innerHTML = w
      ? `<b style="color:${ROUTE}">◆</b> ${esc(w.name)}<span>${gd.route ? `${fmtDist(gd.remaining)} · ${fmtTime(gd.remainingTime)}` : ''}</span>`
      : '<small>No waypoint — click the map to set one</small>'
  }
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
