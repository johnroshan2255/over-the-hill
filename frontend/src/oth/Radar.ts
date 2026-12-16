import * as GFX from './gfx'
import type { Camp } from '../save'
import { type Chart, drawOutPlace, drawPaths, drawPin, drawPlace, drawPlane, drawRoads, drawRoute, drawTracks, type ClaimMark, drawClaim } from './Chart'
import type { Landmarks } from './Landmarks'
import type { MapMeta } from './MapData'
import { fmtDist, fmtTime, type Guide, turnArrow } from './Nav'
import type { Regions } from './Regions'

/**
 * THE RADAR (2026-11-03, the user: "like GTA 5 … using the map we can get there"): the minimap, top left beside the
 * round buttons — HIDDEN until the map button (or N) shows it (the user, 2026-11-03: "move the map on top side with an
 * icon — if I click, the map shows; else no need to show the minimap"); tapping it opens the full map. The chart
 * round the car turned with the camera (what's ahead is up), the car a red arrow a little below
 * the middle (more ahead than behind), the tracks, the places, the pass, your camp, the ROUTE in violet and the
 * WAYPOINT (held at the edge when it's off the radar), N on the rim. It zooms out with speed. Under it a plate: the
 * next turn (arrow + distance), a rock crawl coming up, how far and how long to go.
 *
 * Cheap: the picture is drawn into a canvas a few times a second (north up, centred on the car, a margin round it);
 * between those, each frame only turns and slides that canvas with a CSS transform (the compositor's work — no layout,
 * no paint) and turns the car's arrow and the N. A redraw: when the car's slid > 12 px off its centre, the zoom has
 * changed, the heading's turned > 4° (the icons stay upright), the route moved on (≤ 4×/s), or the chart's done.
 */
export interface RadarOptions {
  lm: Landmarks
  meta: MapMeta
  chart: Chart
  guide: Guide
  camera: GFX.Camera
  carPos: () => GFX.Vector3
  carHeading: () => number
  myCamp: () => Camp | null
  /** Tapping the minimap: the full map. */
  openMap?: () => void
  /** (2026-11-29) its corner's — button: tucked away to a small MINIMAP tab; the tab tapped: back (main.ts keeps the choice) */
  onMinimize?: () => void
  onRestore?: () => void
  /** (co-op) the other players in this world */
  others?: () => readonly { x: number; z: number; heading: number; colour: string }[]
  /** (co-op) the others' marks — MapView's `marks` */
  marks?: () => readonly { sid: number; x: number; z: number; colour: string; name: string }[]
  /** (co-op) the land claimed in this world */
  claims?: () => readonly ClaimMark[]
  /** THE REGIONS (Regions.ts): the fog over those still locked */
  regions?: Regions
  /** YOUR PLANE where it stands (MapView's): marked over the fog */
  plane?: () => { x: number; z: number; heading: number } | null
}

/** The car's place in the box (fractions of its width / height). */
const AX = 0.5, AY = 0.64
const M = 24 // css px of margin round the turning disc

export class Radar {
  private readonly root: HTMLDivElement
  private readonly box: HTMLDivElement
  private readonly cv: HTMLCanvasElement
  private readonly g: CanvasRenderingContext2D
  private readonly arrow: HTMLDivElement
  private readonly north: HTMLDivElement
  private readonly plate: HTMLDivElement
  private W = 0
  private H = 0
  private D = 0
  private dpr = 1
  /** The drawn picture: its centre (m), metres per css px, the heading it was drawn at. */
  private x0 = 0
  private z0 = 0
  private mpp0 = 0
  private head0 = 0
  private mpp = 1.7
  private chartWas = 0
  private routeT = 0
  private plateT = 0
  private plateKey = ''
  private routeKey: unknown = null
  private visible = false
  /** (the minimap tucked away: the tab that brings it back — shown in its place) */
  private readonly tab: HTMLDivElement
  private tabShown = false
  private readonly dir = new GFX.Vector3()
  private readonly off = new AbortController()
  /** (co-op) an arrow per other player, placed each frame over the picture (they move; the picture redraws only as we do) */
  private readonly otherEls: HTMLDivElement[] = []
  /** (co-op) the claims drawn last (a change redraws the picture) */
  private claimsKey = ''
  /** what's unlocked and where the plane stands, as drawn last (a change redraws) */
  private fogKey = ''
  /** (the harness — mapfog.mjs) the last redraw: how long it took, whether any of it showed */
  readonly lastDraw = { ms: 0, open: true, n: 0 }

  constructor(private readonly o: RadarOptions) {
    this.root = document.createElement('div')
    this.root.className = 'oth-radar'
    this.root.style.display = 'none' // (until update() shows it — measured then)
    this.box = document.createElement('div')
    this.box.className = 'oth-radar-box'
    this.cv = document.createElement('canvas')
    this.g = this.cv.getContext('2d')!
    this.arrow = document.createElement('div')
    this.arrow.className = 'oth-radar-car'
    this.north = document.createElement('div')
    this.north.className = 'oth-radar-n'
    this.north.textContent = 'N'
    // (the — in its corner: tucks the minimap away — its own press, not the box's: that opens the map)
    const min = document.createElement('button')
    min.className = 'oth-radar-min'
    min.title = 'Minimise the minimap (N)'
    min.setAttribute('aria-label', 'Minimise the minimap')
    min.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); this.o.onMinimize?.() }, { signal: this.off.signal })
    this.box.append(this.cv, this.arrow, this.north, min)
    this.plate = document.createElement('div')
    this.plate.className = 'oth-radar-plate'
    this.root.append(this.box, this.plate)
    document.body.appendChild(this.root)
    this.layout()
    addEventListener('resize', () => this.layout(), { signal: this.off.signal })
    this.tab = document.createElement('div')
    this.tab.className = 'oth-radar-tab'
    this.tab.title = 'Show the minimap (N)'
    this.tab.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z M9 4v14 M15 6v14"/></svg><span>Minimap</span>'
    this.tab.style.display = 'none'
    this.tab.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); this.o.onRestore?.() }, { signal: this.off.signal })
    document.body.appendChild(this.tab)
    this.box.title = 'Open the map (Tab)'
    this.box.addEventListener('pointerdown', (e) => { e.stopPropagation(); this.o.openMap?.() }, { signal: this.off.signal })
  }

  dispose(): void {
    this.off.abort()
    this.root.remove()
    this.tab.remove()
    document.body.classList.remove('oth-radar-shown', 'oth-radar-tucked')
  }

  /** The box's size (CSS: bigger on a PC, smaller on a phone) → the canvas: the disc the box's corners sweep as it
   *  turns round the car, plus the margin. */
  private layout(): void {
    this.W = this.box.clientWidth
    this.H = this.box.clientHeight
    const r = Math.hypot(Math.max(AX, 1 - AX) * this.W, Math.max(AY, 1 - AY) * this.H)
    this.D = Math.ceil(2 * (r + M))
    this.dpr = Math.min(devicePixelRatio, 2)
    this.cv.width = this.cv.height = Math.round(this.D * this.dpr)
    Object.assign(this.cv.style, { width: `${this.D}px`, height: `${this.D}px`, left: `${AX * this.W - this.D / 2}px`, top: `${AY * this.H - this.D / 2}px` })
    this.arrow.style.left = `${AX * this.W}px`
    this.arrow.style.top = `${AY * this.H}px`
    this.mpp0 = 0 // (redraw)
  }

  /** Per frame (after the cameras): `show` — driving, the map shut; `tab` — the minimap tucked away: its tab instead. */
  update(dt: number, show: boolean, speedKmh: number, tab = false): void {
    if (tab !== this.tabShown) {
      this.tabShown = tab
      this.tab.style.display = tab ? '' : 'none'
      document.body.classList.toggle('oth-radar-tucked', tab) // (the phone's signpost steps down under it — index.html)
    }
    // (measured again as it shows: hidden, the box has no size — a resize while it was away measured nothing)
    if (show !== this.visible) {
      this.visible = show
      this.root.style.display = show ? '' : 'none'
      document.body.classList.toggle('oth-radar-shown', show) // (the compass narrows beside it — index.html)
      if (show) this.layout()
    }
    if (!show || !this.W) return
    const p = this.o.carPos()
    this.o.camera.getWorldDirection(this.dir)
    const head = Math.atan2(this.dir.x, -this.dir.z) // (clockwise from north)
    // the zoom: ~1.7 m a pixel standing, ~3.4 at 90 km/h
    const want = 1.7 + 1.7 * GFX.MathUtils.smoothstep(Math.abs(speedKmh), 15, 90)
    this.mpp += (want - this.mpp) * Math.min(1, dt * 0.8)
    const gd = this.o.guide, r = gd.route
    const dx = (p.x - this.x0) / this.mpp0, dz = (p.z - this.z0) / this.mpp0
    const turned = Math.abs(Math.atan2(Math.sin(head - this.head0), Math.cos(head - this.head0)))
    const key = r ?? gd.waypoint
    const routeMoved = !!r && (this.routeT -= dt) <= 0
    const cl = this.o.claims?.() ?? [], ck = cl.map((c) => `${c.x},${c.z},${c.r},${c.colour}`).join('|')
    if (ck !== this.claimsKey) { this.claimsKey = ck; this.mpp0 = 0 }
    const pl = this.o.plane?.(), R = this.o.regions
    const fk = `${R ? R.unlocked.size + ':' + R.rev + (R.reveal ? 'r' : '') + (R.fogReady ? 'f' : '') : ''}|${pl ? `${Math.round(pl.x)},${Math.round(pl.z)}` : ''}`
    if (fk !== this.fogKey) { this.fogKey = fk; this.mpp0 = 0 }
    // (a region burning open: redrawn as it burns, 5 times a second)
    if (R?.reveal && (this.burnT -= dt) <= 0) { this.burnT = 0.2; this.mpp0 = 0 }
    if (!this.mpp0 || Math.hypot(dx, dz) > 12 || Math.abs(this.mpp / this.mpp0 - 1) > 0.04 || turned > 0.07 || key !== this.routeKey || routeMoved || (this.o.chart.ready ? 1 : 0) + (this.o.chart.farReady ? 1 : 0) !== this.chartWas) {
      this.redraw(p.x, p.z, head)
      this.routeKey = key
      this.routeT = 0.25
    }
    // the slide and the turn since the redraw (CSS: translate first, then turn about the car)
    const tx = (p.x - this.x0) / this.mpp0, tz = (p.z - this.z0) / this.mpp0
    this.cv.style.transform = `rotate(${(-head).toFixed(4)}rad) translate(${(-tx).toFixed(2)}px, ${(-tz).toFixed(2)}px)`
    this.arrow.style.transform = `translate(-50%, -50%) rotate(${(-this.o.carHeading() - head).toFixed(4)}rad)`
    // (co-op) everyone else: their arrows where they are, turned as they face; off the box's edge, hidden
    const others = this.o.others?.() ?? []
    const c = Math.cos(head), sn = Math.sin(head)
    others.forEach((o, i) => {
      let e = this.otherEls[i]
      if (!e) { e = document.createElement('div'); e.className = 'oth-radar-other'; this.box.appendChild(e); this.otherEls.push(e) }
      const vx = (o.x - p.x) / this.mpp, vz = (o.z - p.z) / this.mpp
      const sx = vx * c + vz * sn, sy = -vx * sn + vz * c
      const x = AX * this.W + sx, y = AY * this.H + sy
      const inBox = x > 4 && x < this.W - 4 && y > 4 && y < this.H - 4
      e.style.display = inBox ? '' : 'none'
      if (!inBox) return
      e.style.setProperty('--c', o.colour)
      e.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%) rotate(${(-o.heading - head).toFixed(4)}rad)`
    })
    for (let i = others.length; i < this.otherEls.length; i++) this.otherEls[i].style.display = 'none'
    // N on the rim: north's direction on the screen, out to the box's edge
    const nx = -Math.sin(head), ny = -Math.cos(head)
    const ex = nx > 0 ? (1 - AX) * this.W - 9 : AX * this.W - 9, ey = ny > 0 ? (1 - AY) * this.H - 9 : AY * this.H - 9
    const t = Math.min(ex / Math.max(1e-3, Math.abs(nx)), ey / Math.max(1e-3, Math.abs(ny)))
    this.north.style.transform = `translate(${(AX * this.W + nx * t).toFixed(1)}px, ${(AY * this.H + ny * t).toFixed(1)}px) translate(-50%, -50%)`
    // the plate (4×/s)
    if ((this.plateT -= dt) <= 0) { this.plateT = 0.25; this.writePlate() }
  }

  private burnT = 0

  /**
   * The picture (north up, round the car). ONLY WHAT SHOWS (2026-12-02, the user: "make sure the minimap is optimised —
   * only show and render whichever place is showing"): a view wholly under the fog is the fog alone — no chart, no
   * roads, no places drawn under it; else the lines lying wholly in locked land are left out (Regions.lineOpen), the
   * outland's places too, and the fog — WHITE, light — laid over the rest.
   */
  private redraw(cx: number, cz: number, head: number): void {
    const t0 = performance.now()
    this.x0 = cx; this.z0 = cz; this.mpp0 = this.mpp; this.head0 = head
    this.chartWas = (this.o.chart.ready ? 1 : 0) + (this.o.chart.farReady ? 1 : 0)
    const g = this.g, D = this.D, dp = this.dpr, mpp = this.mpp, C = D / 2
    g.setTransform(dp, 0, 0, dp, 0, 0)
    const P = (x: number, z: number): [number, number] => [C + (x - cx) / mpp, C + (z - cz) / mpp]
    const meta = this.o.meta, half = -meta.inner.origin
    const view = { x0: cx - C * mpp, z0: cz - C * mpp, x1: cx + C * mpp, z1: cz + C * mpp }
    const R = this.o.regions
    // (the fog not painted yet — the first second or two: the view all fog, plain — fogCanvas would build it in one frame)
    const open = !R || R.all || (R.fogReady && R.anyOpen(view.x0, view.z0, view.x1, view.z1))
    this.lastDraw.open = open; this.lastDraw.n++
    // the ground: beyond the box a dark olive; the chart over the part of it that's in the box — none of it, the view
    // all fog: the fog's white alone (its billows, tinted to the sky's — Regions.fogCanvas)
    g.fillStyle = open ? '#3b3a31' : '#eef0f3'
    g.fillRect(0, 0, D, D)
    if (!open) {
      this.fogOver(g, view, P, mpp)
      this.marks(g, cx, cz, head, view, P, mpp, false)
      this.lastDraw.ms = performance.now() - t0
      return
    }
    const chart = this.o.chart
    // (the outland's own chart under the box's — 2026-11-11: the playable land beyond the box)
    if (chart.farReady && chart.far) {
      const fh = chart.farHalf, x0 = Math.max(-fh, view.x0), z0 = Math.max(-fh, view.z0), x1 = Math.min(fh, view.x1), z1 = Math.min(fh, view.z1)
      if (x1 > x0 && z1 > z0) {
        const cs = chart.far.width / (2 * fh), [ax, ay] = P(x0, z0)
        g.drawImage(chart.far, (x0 + fh) * cs, (z0 + fh) * cs, (x1 - x0) * cs, (z1 - z0) * cs, ax, ay, (x1 - x0) / mpp, (z1 - z0) / mpp)
      }
    }
    if (chart.ready) {
      const x0 = Math.max(-half, view.x0), z0 = Math.max(-half, view.z0), x1 = Math.min(half, view.x1), z1 = Math.min(half, view.z1)
      if (x1 > x0 && z1 > z0) {
        const cs = chart.S / (2 * half), [ax, ay] = P(x0, z0)
        g.drawImage(chart.canvas, (x0 + half) * cs, (z0 + half) * cs, (x1 - x0) * cs, (z1 - z0) * cs, ax, ay, (x1 - x0) / mpp, (z1 - z0) / mpp)
      }
    }
    const shown = R ? R.lineOpen.bind(R) : undefined
    drawRoads(g, meta, P, 2.6, view, shown)
    drawPaths(g, meta, P, 1.5, view, shown)
    drawTracks(g, meta, P, 2.2, view, shown)
    // (the fog over the regions still locked — Regions.ts)
    this.fogOver(g, view, P, mpp)
    this.marks(g, cx, cz, head, view, P, mpp, true)
    this.lastDraw.ms = performance.now() - t0
  }

  /** The fog (Regions.fogCanvas — the whole country's) over the view. */
  private fogOver(g: CanvasRenderingContext2D, view: { x0: number; z0: number; x1: number; z1: number }, P: (x: number, z: number) => [number, number], mpp: number): void {
    const R = this.o.regions
    if (!R || R.all || !R.fogReady) return
    const H = R.half, x0 = Math.max(-H, view.x0), z0 = Math.max(-H, view.z0), x1 = Math.min(H, view.x1), z1 = Math.min(H, view.z1)
    if (x1 > x0 && z1 > z0) { const fog = R.fogCanvas(), fsc = fog.width / (2 * H), [ax, ay] = P(x0, z0); g.drawImage(fog, (x0 + H) * fsc, (z0 + H) * fsc, (x1 - x0) * fsc, (z1 - z0) * fsc, ax, ay, (x1 - x0) / mpp, (z1 - z0) / mpp) }
  }

  /** Over the fog: the route, the places that show, claims, your camp, your plane, the waypoint (icons upright — the
   *  canvas turns by −head on the screen). `open`: any of the view shows (else only what's always marked). */
  private marks(g: CanvasRenderingContext2D, cx: number, cz: number, head: number, view: { x0: number; z0: number; x1: number; z1: number }, P: (x: number, z: number) => [number, number], mpp: number, open: boolean): void {
    const R = this.o.regions, meta = this.o.meta, C = this.D / 2
    // the route ahead
    const gd = this.o.guide, r = gd.route
    if (r) drawRoute(g, r.pts, r.off, P, 3.6, r.seg, r.pos())
    // upright icons (the canvas turns by −head on the screen)
    const up = (x: number, y: number, f: () => void) => { g.save(); g.translate(x, y); g.rotate(head); f(); g.restore() }
    const inView = (x: number, z: number) => x > view.x0 && x < view.x1 && z > view.z0 && z < view.z1
    // (the places: the towers show through the fog, the rest only where it's open — Landmarks.hidden)
    for (const l of this.o.lm.list) if (inView(l.x, l.z) && !this.o.lm.hidden(l)) { const [x, y] = P(l.x, l.z); up(x, y, () => drawPlace(g, l, this.o.lm.found.has(l.id) || (l.kind === 'shop' || l.kind === 'fuel') || !!R?.ofTower(l.id), 0, 0, 0.62)) }
    if (open) for (const q of meta.outland?.places ?? []) if (inView(q.x, q.z) && (!R || R.open(q.x, q.z))) { const [x, y] = P(q.x, q.z); up(x, y, () => drawOutPlace(g, q.kind, 0, 0, 0.62)) }
    // (co-op) the land claimed: its circle and its flag (upright)
    for (const c of this.o.claims?.() ?? []) {
      if (c.x + c.r < view.x0 || c.x - c.r > view.x1 || c.z + c.r < view.z0 || c.z - c.r > view.z1) continue
      const [x, y] = P(c.x, c.z)
      g.save(); g.translate(x, y); g.rotate(head); drawClaim(g, 0, 0, c.r / mpp, c.colour, 0.75, c.mine); g.restore()
    }
    const mine = this.o.myCamp()
    if (mine && inView(mine.x, mine.z)) {
      const [x, y] = P(mine.x, mine.z)
      up(x, y, () => { g.font = '13px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.fillText('⛺', 0, 0) })
    }
    // your plane (turned as it stands; the disc upright with the rest)
    const pl = this.o.plane?.()
    if (pl && inView(pl.x, pl.z)) { const [x, y] = P(pl.x, pl.z); g.save(); g.translate(x, y); drawPlane(g, 0, 0, 0.78, -pl.heading); g.restore() }
    // (co-op) the others' marks, each in its player's colour, held inside the box's edge as the waypoint is — so the
    // way to it shows
    for (const m of this.o.marks?.() ?? []) {
      const c = Math.cos(head), s = Math.sin(head)
      const vx = (m.x - cx) / mpp, vz = (m.z - cz) / mpp
      let sx = vx * c + vz * s, sy = -vx * s + vz * c
      const lx = AX * this.W - 12, rx = (1 - AX) * this.W - 12, ty = AY * this.H - 26, by = (1 - AY) * this.H - 6
      const f = Math.max(sx < 0 ? -sx / lx : sx / rx, sy < 0 ? -sy / ty : sy / by, 1)
      sx /= f; sy /= f
      const [x, y] = [C + sx * c - sy * s, C + sx * s + sy * c]
      up(x, y, () => drawPin(g, 0, 0, 0.62, m.colour))
    }
    // the waypoint, held inside the box's edge when it's off the radar
    const w = gd.waypoint, tgt = w
    if (tgt) {
      const c = Math.cos(head), s = Math.sin(head)
      const vx = (tgt.x - cx) / mpp, vz = (tgt.z - cz) / mpp
      // (on the screen: turned by −head)
      let sx = vx * c + vz * s, sy = -vx * s + vz * c
      const lx = AX * this.W - 12, rx = (1 - AX) * this.W - 12, ty = AY * this.H - 26, by = (1 - AY) * this.H - 6
      const f = Math.max(sx < 0 ? -sx / lx : sx / rx, sy < 0 ? -sy / ty : sy / by, 1)
      sx /= f; sy /= f
      const [x, y] = [C + sx * c - sy * s, C + sx * s + sy * c]
      up(x, y, () => drawPin(g, 0, 0, 0.75))
    }
  }

  private writePlate(): void {
    const gd = this.o.guide, r = gd.route
    let html = ''
    const w = gd.waypoint
    if (w && r) {
      // the next turn (its arrow, how far) — or, none left on this leg, where it ends; then how far / long in all
      const n = r.next()
      const what = r.roughAhead(150) ? 'rock crawl — slow' : n ? (n.m.kind === 'leave' ? 'leave the track' : n.m.kind === 'join' ? 'onto the track' : '') : ''
      const lead = (n ? `<i>${turnArrow(n.m.turn)}</i><b>${fmtDist(n.dist)}</b>` : `<i>◆</i><b>${esc(w.name)}</b>`) + (what ? `<small>${what}</small>` : '')
      html = `${lead}<span>${fmtDist(gd.remaining)} · ${fmtTime(gd.remainingTime)}</span>`
    }
    if (html === this.plateKey) return
    this.plateKey = html
    this.plate.innerHTML = html
    this.plate.classList.toggle('on', !!html)
  }
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
