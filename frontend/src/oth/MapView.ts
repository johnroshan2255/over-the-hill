import * as GFX from './gfx'
import type { Camp } from '../save'
import { SECRET } from './Wardens'
import { type Chart, type ClaimMark, claimTag, drawClaim, drawOutPlace, drawPin, drawPlane, drawPaths, drawPlace, drawRoads, drawRoute, drawTracks, ICON, label, onMap, ROUTE, wardenBig } from './Chart'
import type { Landmarks } from './Landmarks'
import type { Landmark, MapMeta } from './MapData'
import { fmtDist, fmtTime, type Guide, type Waypoint } from './Nav'
import type { WorldId } from './World'
import type { Regions } from './Regions'
import { MapFog } from './MapFog'
import { urlParams } from '../devtools'

/**
 * THE MAP and THE COMPASS (2026-10-27, the user: "add those" — OTH's map with its highlighted places; 2026-11-03, the
 * user: "like GTA 5 — mark a destination on the map and it shows the fastest route like Google Maps"):
 *
 * Tab (or the MAP button) opens the CHART (Chart.ts) with the tracks (rock-crawling routes dashed), the bridges, every
 * LANDMARK (its icon and name once discovered, a "?" until then), your camp and the car as an arrow. (The pass to
 * the desert and the desert's tab went with the desert, 2026-11-18.)
 *   click / tap   set the WAYPOINT there (on a place: that place); on the waypoint: clear it
 *   drag          move the chart · wheel, + / −: zoom (about the pointer) · Z: the whole map ⇄ 800 m round the car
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
  /** (co-op) the land claimed in this world */
  claims?: () => readonly ClaimMark[]
  /** THE REGIONS (Regions.ts): the fog over those still locked, the burn as one opens */
  regions?: Regions
  /** FLYING (Plane.ts — PLANE.md §6): the plane's track (x, z pairs) and the GPS's way through the air — straight to the
   *  waypoint, onto a strip's centre line when it's a strip; null: not flying */
  flight?: () => { track: readonly number[]; path: readonly [number, number][] | null } | null
  /** TELEPORT (2026-12-14 — the user: "if it's unlocked you can teleport there — click the map, it asks mark or teleport";
   *  co-op: what the host unlocked, the map being the host's): there now — null when done, else why not */
  teleport?: (x: number, z: number) => string | null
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
  private css = 0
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
    close.title = 'Close (Tab)'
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
    hint.textContent = 'Click: mark (unlocked: mark or teleport) · drag: move · wheel / Z: zoom · right-click / Del: clear · Tab: close'
    this.root.append(bar, this.stack, foot, hint)
    document.body.appendChild(this.root)
    this.pointer(sig)
    // (no button of its own: the round map button shows the minimap, and tapping that opens this — main.ts)
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Tab') { e.preventDefault(); this.toggle() }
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
    V.cx = x; V.cz = z; V.v = v
    this.clampView(this.tab)
    if (!this.open) this.toggle()
    this.banner?.remove()
    const b = (this.banner = document.createElement('div'))
    b.className = 'oth-map-unlock'
    b.innerHTML = `<b>${esc(name)}</b><span>Region unlocked</span><em>${esc(pay)}</em>`
    this.root.appendChild(b)
    setTimeout(() => { if (this.banner === b) { b.classList.add('out'); setTimeout(() => b.remove(), 600) } }, 5200)
    this.draw()
  }
  private banner: HTMLDivElement | null = null

  toggle(): void {
    this.open = !this.open
    this.pick?.remove(); this.pick = null
    this.root.classList.toggle('on', this.open)
    // (the HUD under it hidden — index.html)
    document.body.classList.toggle('oth-map-open', this.open)
    if (this.open) {
      this.o.chart.finish()
      this.draw()
    }
  }

  /** Per frame: the chart painted a slice at a time, the compass (10 Hz), the open map (5 Hz). */
  update(dt: number): void {
    this.o.chart.step(2.5)
    // (a region burning open: every frame)
    const burning = this.o.regions?.reveal != null
    // (a burn: 30 times a second — every frame cost a slow phone a third of its rate, and 30 reads as smooth)
    if (this.open && (this.drawT -= dt) <= 0) { this.drawT = burning ? 1 / 30 : 0.2; this.draw() }
    // (the fog's volume: every frame — it drifts)
    if (this.open && this.fog && this.o.regions && this.css) {
      const V = this.view(this.tab)
      this.fog.render(this.o.regions, V.cx, V.cz, V.v, this.o.regions.half, this.css, performance.now() / 1000)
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
    if (!v) this.views.set(id, (v = { cx: 0, cz: 0, v: this.half(id) }))
    return v
  }

  private clampView(id: WorldId): void {
    const V = this.view(id), H = this.reach(id)
    V.v = Math.max(150, Math.min(H, V.v))
    V.cx = Math.max(-H + V.v, Math.min(H - V.v, V.cx))
    V.cz = Math.max(-H + V.v, Math.min(H - V.v, V.cz))
  }

  /** Zoom by k (< 1 in) about the canvas point (px, py) — its centre by default. */
  private zoomBy(k: number, px?: number, py?: number): void {
    const V = this.view(this.tab)
    const [wx, wz] = px === undefined ? [V.cx, V.cz] : this.unproject(px, py!)
    const v = Math.max(150, Math.min(this.reach(this.tab), V.v * k)), f = v / V.v
    V.cx = wx - (wx - V.cx) * f
    V.cz = wz - (wz - V.cz) * f
    V.v = v
    this.clampView(this.tab)
    this.draw()
  }

  /** Z: the whole map ⇄ 800 m round the car. */
  private zoomToggle(): void {
    const V = this.view(this.tab), H = this.reach(this.tab)
    if (V.v > 900) {
      const p = this.o.carPos()
      V.v = 800
      V.cx = p.x; V.cz = p.z
    } else { V.v = H; V.cx = V.cz = 0 }
    this.clampView(this.tab)
    this.draw()
  }

  private unproject(px: number, py: number): [number, number] {
    const V = this.view(this.tab), S = this.canvas.width
    return [V.cx - V.v + (px / S) * 2 * V.v, V.cz - V.v + (py / S) * 2 * V.v]
  }

  private pointer(sig: { signal: AbortSignal }): void {
    const c = this.canvas
    let down: { x: number; y: number; cx: number; cz: number; moved: boolean } | null = null
    const dpr = () => c.width / c.clientWidth
    c.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return
      const V = this.view(this.tab)
      down = { x: e.clientX, y: e.clientY, cx: V.cx, cz: V.cz, moved: false }
      c.setPointerCapture(e.pointerId)
    }, sig)
    c.addEventListener('pointermove', (e) => {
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
    c.addEventListener('pointerup', (e) => {
      const d = down
      down = null
      c.style.cursor = ''
      if (!d || d.moved) return
      const r = c.getBoundingClientRect()
      this.clickAt((e.clientX - r.left) * dpr(), (e.clientY - r.top) * dpr())
    }, sig)
    c.addEventListener('pointercancel', () => { down = null }, sig)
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

  /** A click on the chart: on the waypoint → clear it; on a place → that; anywhere else → a waypoint there. */
  private clickAt(px: number, py: number): void {
    if (this.pick) { this.pick.remove(); this.pick = null; return }   // (a click away from the choice: it goes)
    const s = this.shown()
    const V = this.view(this.tab), S = this.canvas.width, k = S / 640
    const P = (x: number, z: number): [number, number] => [((x - V.cx + V.v) / (2 * V.v)) * S, ((z - V.cz + V.v) / (2 * V.v)) * S]
    const hit = (x: number, z: number, r = 14) => { const [a, b] = P(x, z); return Math.hypot(a - px, b - py) < r * k }
    const w = this.o.guide.waypoint
    if (w && w.world === this.tab && hit(w.x, w.z - 15 * k * ((2 * V.v) / S), 16)) { this.setWaypoint(null); return }
    for (const l of s.places) if (onMap(l, s.found.has(l.id)) && !this.o.lm.hidden(l) && hit(l.x, l.z)) { this.setWaypoint({ world: this.tab, x: l.x, z: l.z, name: s.found.has(l.id) ? l.name : 'Unexplored place' }); return }
    const [x, z] = this.unproject(px, py)
    const wp = { world: this.tab, x, z, name: 'Waypoint' }
    // (unlocked ground — the fog off it, as shown: in co-op the host's — MARK or TELEPORT)
    if (this.o.teleport && this.o.regions?.open(x, z)) { this.ask(px, py, wp); return }
    this.setWaypoint(wp)
  }
  /** MARK / TELEPORT by the click */
  private pick: HTMLDivElement | null = null
  private ask(px: number, py: number, wp: Waypoint): void {
    this.pick?.remove()
    const d = Math.min(devicePixelRatio, 2), box = document.createElement('div')
    box.className = 'oth-map-pick'
    box.style.cssText = `position:absolute;z-index:5;left:${Math.min(px / d, this.css - 150)}px;top:${Math.min(py / d, this.css - 80)}px;display:flex;flex-direction:column;gap:2px;background:rgba(14,14,14,0.94);border-left:3px solid #f5a623;padding:4px;font:600 14px/1 'Oswald','Bebas Neue',sans-serif;text-transform:uppercase;letter-spacing:0.06em`
    const btn = (t: string, fn: () => void) => {
      const b = document.createElement('button')
      b.textContent = t
      b.style.cssText = 'all:unset;cursor:pointer;padding:9px 14px;color:#f2ebe0;background:rgba(255,255,255,0.06);min-width:118px'
      b.addEventListener('pointerenter', () => { b.style.background = '#f5a623'; b.style.color = '#111' })
      b.addEventListener('pointerleave', () => { b.style.background = 'rgba(255,255,255,0.06)'; b.style.color = '#f2ebe0' })
      b.addEventListener('pointerdown', (e) => e.stopPropagation())
      b.addEventListener('click', (e) => { e.stopPropagation(); box.remove(); this.pick = null; fn() })
      box.append(b)
    }
    btn('◆ Mark', () => this.setWaypoint(wp))
    btn('➜ Teleport', () => {
      const why = this.o.teleport!(wp.x, wp.z)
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
    this.draw()
  }

  private draw(): void {
    if (!this.open) return
    // (the bar, the foot and the hint round it — no hint on a phone)
    const css = Math.max(220, Math.round(Math.min(innerWidth * 0.94, innerHeight - (document.body.classList.contains('touch') ? 84 : 132))))
    const dpr = Math.min(devicePixelRatio, 2), S = Math.round(css * dpr)
    if (this.canvas.width !== S) {
      this.canvas.width = this.canvas.height = this.under.width = this.under.height = S
      this.stack.style.width = this.stack.style.height = `${css}px`
    }
    this.css = css
    // (the fog's volume, made the first time there's fog to draw — MapFog; null: no WebGL2, the flat fog)
    if (this.fog === undefined && this.o.regions) {
      this.fog = urlParams().get('mapfog') === '0' ? null : MapFog.make(document.body.classList.contains('touch'))
      if (this.fog) { this.fog.canvas.className = 'oth-map-fog'; this.stack.insertBefore(this.fog.canvas, this.canvas) }
    }
    const k = S / 640
    // (the chart and its ways: the layer under the fog)
    let g = this.uctx
    const V = this.view(this.tab), half = this.half(this.tab)
    this.clampView(this.tab)
    const P = (x: number, z: number): [number, number] => [((x - V.cx + V.v) / (2 * V.v)) * S, ((z - V.cz + V.v) / (2 * V.v)) * S]
    // the ground: the world's chart
    g.fillStyle = '#e6d6b8'
    g.fillRect(0, 0, S, S)
    const src: HTMLCanvasElement = this.o.chart.canvas
    // (the outland's chart under the box's: its relief and snow)
    const far = this.o.chart.far
    if (far && this.o.chart.farReady) {
      const fh = this.o.chart.farHalf, fs = far.width
      g.imageSmoothingEnabled = true
      g.drawImage(far, ((V.cx - V.v + fh) / (2 * fh)) * fs, ((V.cz - V.v + fh) / (2 * fh)) * fs, (V.v / fh) * fs, (V.v / fh) * fs, 0, 0, S, S)
    }
    if (src) {
      const cs = src.width
      g.imageSmoothingEnabled = true
      g.drawImage(src, ((V.cx - V.v + half) / (2 * half)) * cs, ((V.cz - V.v + half) / (2 * half)) * cs, (V.v / half) * cs, (V.v / half) * cs, 0, 0, S, S)
    }
    const s = this.shown()
    const gd = this.o.guide, w = gd.waypoint
    if (s) {
      const zoomK = Math.max(0.55, 1 + 0.8 * (1 - V.v / half))
      const R = this.o.regions
      // (only the roads in view — padded by 10 px of ground: zoomed out, a stroke is many metres wide — and none lying
      //  wholly under the fog: Regions.lineOpen)
      const pad = (10 * 2 * V.v) / S, shown = R ? R.lineOpen.bind(R) : undefined
      drawRoads(g, s.meta, P, 1.9 * k * zoomK, { x0: V.cx - V.v - pad, z0: V.cz - V.v - pad, x1: V.cx + V.v + pad, z1: V.cz + V.v + pad }, shown)
      drawPaths(g, s.meta, P, 1.1 * k * zoomK, { x0: V.cx - V.v, z0: V.cz - V.v, x1: V.cx + V.v, z1: V.cz + V.v }, shown)
      drawTracks(g, s.meta, P, 1.6 * k * zoomK, { x0: V.cx - V.v, z0: V.cz - V.v, x1: V.cx + V.v, z1: V.cz + V.v }, shown)
      const ms = s.meta.mud?.marsh
      if (ms && (!R || R.open(ms.x, ms.z))) { const [mx, my] = P(ms.x, ms.z); label(g, 'The Bog', mx, my, '#4a3423', Math.round(12 * k), true) }
      // THE FOG over the regions still locked (Regions.ts — the whole country's, R.half), burnt back from a tower as
      // its region opens
      if (R && !this.fog?.ready) {
        const fog = R.fogCanvas(), fs = fog.width, fh = R.half
        g.imageSmoothingEnabled = true
        g.drawImage(fog, ((V.cx - V.v + fh) / (2 * fh)) * fs, ((V.cz - V.v + fh) / (2 * fh)) * fs, (V.v / fh) * fs, (V.v / fh) * fs, 0, 0, S, S)
      }
      // (the marks: the layer over the fog)
      g = this.ctx
      g.clearRect(0, 0, S, S)
      if (R && this.fog) { const V2 = this.view(this.tab); this.fog.render(R, V2.cx, V2.cz, V2.v, R.half, css, performance.now() / 1000) }
      // the route: from the car on — flying, the plane's own track and its way through the air instead
      const fl = this.o.flight?.()
      if (fl) drawFlight(g, fl.track, fl.path, P, k * zoomK)
      else if (gd.route) drawRoute(g, gd.route.pts, gd.route.off, P, 3.2 * k * zoomK, gd.route.seg, gd.route.pos())
      // the places (under fog: none but the towers — a region burning open: each popped in as the ring passes it)
      const R2 = this.o.regions, rv = R2?.reveal, ring = R2?.ring() ?? null
      for (const l of s.places) {
        const [x, y] = P(l.x, l.z)
        const tower = !!R2?.ofTower(l.id), shop = l.kind === 'shop' || l.kind === 'fuel'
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
        const small = l.kind === 'warden' && !wardenBig(l)
        drawPlace(g, l, found, x, y, (small ? k * 0.72 : k) * (tower ? 1.25 : 1) * pop)
        if (found && (!small || V.v < 2200)) label(g, l.name, x, y + (small ? 13 : tower ? 20 : 17) * k, '#3a2414', Math.round((small ? 9 : 10.5) * k), false)
      }
      // the outland's places and its great peaks (always named: they are what there is to drive out to)
      // (under the fog: not shown — 2026-12-02, the whole country locked)
      for (const q of s.meta.outland?.places ?? []) {
        if (R2 && !R2.open(q.x, q.z)) continue
        const [x, y] = P(q.x, q.z)
        drawOutPlace(g, q.kind, x, y, k)
        label(g, q.name, x, y + 17 * k, q.kind === 'worldtree' ? '#234d19' : '#3a2414', Math.round((q.kind === 'worldtree' ? 12.5 : 10.5) * k), false)
      }
      if (V.v < 5200) for (const pk of (s.meta.outland?.peaks ?? []).slice(1, 9)) {
        if (!pk.name || (R2 && !R2.open(pk.x, pk.z))) continue
        const [x, y] = P(pk.x, pk.z)
        label(g, `▲ ${pk.name} ${Math.round(pk.h)} m`, x, y, '#4a4038', Math.round(10 * k), true)
      }
      // the camp (the spawn), your own
      const [sx, sy] = P(s.meta.spawn.x, s.meta.spawn.z)
      label(g, '⛺ Camp', sx, sy, '#3a2414', Math.round(10.5 * k), false)
      const mine = this.o.myCamp()
      if (mine) { const [cx, cy] = P(mine.x, mine.z); label(g, '⛺ Your camp', cx, cy, '#5a2a14', Math.round(10.5 * k), false) }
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
    if (pl) { const [px, py] = P(pl.x, pl.z); drawPlane(g, px, py, k * 1.1, -pl.heading); label(g, 'Your plane', px, py + 21 * k, '#16120d', Math.round(10.5 * k), false) }
    // the waypoint
    if (w?.world === this.tab) {
      const [wx, wy] = P(w.x, w.z)
      drawPin(g, wx, wy, k)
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
      g.fillStyle = o.colour; g.strokeStyle = '#fff'; g.lineWidth = 2 * k
      // (a weapon lying in a ruin — Weapons.ts Pickups.marks: a diamond; a player: an arrow)
      if ((o as { site?: boolean }).site) { g.beginPath(); g.moveTo(0, -8 * k); g.lineTo(7 * k, 0); g.lineTo(0, 8 * k); g.lineTo(-7 * k, 0); g.closePath(); g.fill(); g.stroke() }
      else { g.beginPath(); g.moveTo(0, -10 * k); g.lineTo(6.5 * k, 7 * k); g.lineTo(0, 3.5 * k); g.lineTo(-6.5 * k, 7 * k); g.closePath(); g.fill(); g.stroke() }
      g.restore()
      label(g, o.name, ox, oy + 17 * k, '#16120d', Math.round(11 * k), false)
    }
    // the car
    {
      const p = this.o.carPos(), [px, py] = P(p.x, p.z), h = this.o.carHeading()
      g.save(); g.translate(px, py); g.rotate(-h)
      g.fillStyle = '#e8492b'; g.strokeStyle = '#fff'; g.lineWidth = 2 * k
      g.beginPath(); g.moveTo(0, -11 * k); g.lineTo(7 * k, 8 * k); g.lineTo(0, 4 * k); g.lineTo(-7 * k, 8 * k); g.closePath(); g.fill(); g.stroke()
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
