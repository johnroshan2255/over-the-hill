/**
 * THE BENCHMARK (2026-12-10 — the user: "I want exact numbers because I am going to publish"): one fixed run, the same on
 * every device, that anyone opens by a link (`?benchmark=1`) — no install, no harness — and that ends on a screen of
 * numbers to read or copy. Emulation can't give a Chromebook's or a phone's real figures (Chrome can't slow a GPU); this
 * runs ON the device.
 *
 *   START      the load done, the film held on its first (black) frame: START (a click — the sound unlocked as in play)
 *   THE FILM   the opening film whole (~86 s: dawn, the tower, the falls, the island and co-op's cars, the rain from the
 *              driver's seat, the plane, the World Tree, the drive home) — a fixed camera through the whole country
 *   THE DRIVE  ~40 s at speed on the valley's nearest track from the knoll, the real physics, the chase camera, the HUD —
 *              driven by the benchmark's own hand on the controls (Vehicle.pilot, as drivetour.mjs's driver)
 *   RESULTS    per part and overall: average fps, the 1 % low (the fps of the 99th-percentile frame), the worst frame,
 *              frames over 50 ms; the CPU's ms a frame (the game's own update) and the GPU's (where the browser can time
 *              it — WebGPU's timestamp queries, else "n/a"); the device (GPU, renderer, screen, threads, memory), the
 *              settings it ran with, the load's seconds — COPY (the whole as JSON), AGAIN, TITLE.
 *
 * The player's own settings are used (Quality, anti-aliasing, resolution, grass thinning) — a benchmark of what they'd
 * play; the frame-rate limit is lifted for it, nothing is saved (?save=0), no helper, no tips, no companion.
 * `window.__othBench` holds the result for a harness. src/main.ts sets the URL's switches; oth/main.ts hands it the game.
 */

/** What the game hands the benchmark. */
export interface BenchHost {
  /** the opening film: on, its clock (s) */
  film(): { on: boolean; t: number }
  /** the film's clock let go (it was held on its first frame) */
  startFilm(): void
  /** the car: its pilot hook, where it is, its sim, put somewhere */
  car: {
    pilot: ((dt: number, sim: { body: { translation(): { x: number; z: number }; rotation(): { x: number; z: number } }; speed: number; heading: number; controls: Record<string, unknown> }, manual: boolean, up: number) => boolean) | null
    readonly pos: { x: number; z: number }
    placeAt(x: number, z: number, heading: number): void
  }
  /** the valley's tracks (polylines [x, z][]) */
  ways(): [number, number][][]
  /** the game's own update, ms a frame (smoothed) */
  cpuMs(): number
  /** the GPU's ms for the last frame, or undefined where the browser can't time it */
  gpuMs(): number | undefined
  /** the results up: the world no longer drawn (it ran on under them, the GPU busy for nothing) */
  rest(): void
  /** the device and the settings, to print */
  info(): Record<string, string | number | boolean>
  /** the grass's thickness now (1 … 0.45 — the grass thinning) */
  grass(): number
  /** before the drive: the sky clear, the car whole (the same every run) */
  prepDrive(): void
}

/** The film's parts (Intro.ts — introshots.mjs's own list) */
const SHOTS: [number, number, string][] = [[0, 8, 'Dawn'], [8, 15.5, 'The tower'], [15.5, 24, 'The falls'], [24, 31.5, 'The island'], [31.5, 38, 'Hill climb'], [38, 44, 'King of the hill'], [44, 50.25, 'The tow'], [50.25, 55.75, 'Rain, inside'], [55.75, 59, 'Rain, outside'], [59, 65.25, 'The plane'], [65.25, 72.25, 'The World Tree'], [72.25, 87, 'The drive home']]
const DRIVE_S = 40, SPEED = 18

interface Part { name: string; dts: number[]; cpu: number[]; gpu: number[]; grass: number[] }
export interface BenchPart { name: string; frames: number; seconds: number; fps: number; low1: number; worstMs: number; over50: number; cpuMs: number; gpuMs: number | null; grassMin: number }
export interface BenchResult { version: 1; when: string; loadS: number; film: boolean; device: Record<string, string | number | boolean>; parts: BenchPart[]; overall: BenchPart }

export class Bench {
  private readonly el = document.createElement('div')
  private parts: Part[] = []
  private cur: Part | null = null
  private last = 0
  private phase: 'wait' | 'film' | 'drive' | 'done' = 'wait'
  private driveT0 = 0
  private loadS = 0
  private filmRan = false

  constructor(private readonly host: BenchHost) {
    const st = document.createElement('style')
    st.textContent = CSS
    document.head.appendChild(st)
    this.el.className = 'oth-bench'
    document.body.appendChild(this.el)
  }

  /** The load is over, the film held on its first frame: the START screen. */
  ready(): void {
    // (from the page's start — performance.now()'s origin is the navigation: the download, the title's script, the build)
    this.loadS = performance.now() / 1000
    const d = this.host.info()
    this.el.innerHTML = `<div class="ob-card"><h2>Benchmark</h2>
      <p>About two minutes: the opening film through the whole country, then a drive. <b>Don't touch anything</b> until the results show.</p>
      <p class="ob-dim">${esc(String(d.gpu))} · ${esc(String(d.renderer))} · ${esc(String(d.screen))} · Quality ${esc(String(d.quality))}</p>
      <button class="ob-btn" data-go>Start</button></div>`
    this.el.querySelector<HTMLButtonElement>('[data-go]')!.onclick = () => {
      this.el.innerHTML = ''
      this.el.classList.add('ob-off')
      this.phase = 'film'
      this.last = 0
      this.filmRan = this.host.film().on
      this.host.startFilm()
      requestAnimationFrame((t) => this.frame(t))
    }
  }

  private frame(now: number): void {
    if (this.phase === 'done') return
    const dt = this.last ? now - this.last : 0
    this.last = now
    let name = ''
    if (this.phase === 'film') {
      const f = this.host.film()
      if (!f.on) { this.phase = 'drive'; this.drive(); name = '' }
      else name = SHOTS.find(([a, b]) => f.t >= a && f.t < b)?.[2] ?? SHOTS[SHOTS.length - 1][2]
    }
    if (this.phase === 'drive') {
      name = 'The drive'
      if (now - this.driveT0 > DRIVE_S * 1000) { this.finish(); return }
    }
    if (name) {
      if (!this.cur || this.cur.name !== name) {
        this.cur = this.parts.find((p) => p.name === name) ?? null
        if (!this.cur) { this.cur = { name, dts: [], cpu: [], gpu: [], grass: [] }; this.parts.push(this.cur) }
        // (a part's first frame carries the time of the cut before it: not counted)
      } else if (dt > 0) {
        this.cur.dts.push(dt)
        this.cur.cpu.push(this.host.cpuMs())
        const g = this.host.gpuMs()
        if (g !== undefined && Number.isFinite(g) && g > 0) this.cur.gpu.push(g)
        this.cur.grass.push(this.host.grass())
      }
    }
    requestAnimationFrame((t) => this.frame(t))
  }

  /** THE DRIVE: the nearest valley track to the car, from its nearest point, the way with the most road ahead; the
   *  benchmark's hand on the controls — look ahead along it, steer to it, slow for its bends; stuck, rolled or off it:
   *  put back on it further on (as drivetour.mjs). */
  private drive(): void {
    this.host.prepDrive()
    const car = this.host.car, P = car.pos
    let best: [number, number][] = [], bestD = Infinity, bestI = 0
    for (const L of this.host.ways()) {
      const pts = dense(L)
      for (let i = 0; i < pts.length; i++) { const d = (pts[i][0] - P.x) ** 2 + (pts[i][1] - P.z) ** 2; if (d < bestD) { bestD = d; best = pts; bestI = i } }
    }
    // (the way's longer side: forward, or the points reversed)
    let pts = best.slice(bestI)
    if (bestI > best.length - bestI) pts = best.slice(0, bestI + 1).reverse()
    if (pts.length < 10) { this.driveT0 = performance.now(); return }
    let idx = 0, bestIdx = 0, bestT = performance.now(), resetAt = -1e9, rolled = 0
    const put = (j: number) => { const q = pts[Math.min(pts.length - 1, j + 3)]; car.placeAt(pts[j][0], pts[j][1], Math.atan2(-(q[0] - pts[j][0]), -(q[1] - pts[j][1]))) }
    put(0)
    car.pilot = (_dt, sim) => {
      const t = sim.body.translation()
      let bi = idx, bd = 1e18
      for (let i = Math.max(0, idx - 5); i < Math.min(pts.length, idx + 60); i++) { const d = (pts[i][0] - t.x) ** 2 + (pts[i][1] - t.z) ** 2; if (d < bd) { bd = d; bi = i } }
      idx = bi
      const now = performance.now()
      if (idx > bestIdx + 1) { bestIdx = idx; bestT = now }
      const q = sim.body.rotation(), upY = 1 - 2 * (q.x * q.x + q.z * q.z)
      rolled = upY < 0.4 ? rolled + 1 : 0
      const off = Math.hypot(pts[idx][0] - t.x, pts[idx][1] - t.z)
      if (idx >= pts.length - 8) { idx = bestIdx = 0; pts.reverse(); put(0); bestT = resetAt = now; return true }
      if (now - resetAt > 2000 && (now - bestT > 4000 || rolled > 30 || off > 25)) { const j = Math.min(pts.length - 9, Math.max(idx, bestIdx) + 15); put(j); idx = bestIdx = j; bestT = resetAt = now; return true }
      const v = Math.abs(sim.speed), A = pts[Math.min(pts.length - 1, idx + Math.round((5 + 0.55 * v) / 2))]
      let err = Math.atan2(-(A[0] - t.x), -(A[1] - t.z)) - sim.heading
      err = Math.atan2(Math.sin(err), Math.cos(err))
      let bend = 0
      for (let k = 0; k < 3; k++) {
        const a = pts[Math.min(pts.length - 1, idx + k * 8)], b = pts[Math.min(pts.length - 1, idx + k * 8 + 8)], c = pts[Math.min(pts.length - 1, idx + k * 8 + 16)]
        const h1 = Math.atan2(b[0] - a[0], b[1] - a[1]), h2 = Math.atan2(c[0] - b[0], c[1] - b[1])
        bend = Math.max(bend, Math.abs(Math.atan2(Math.sin(h2 - h1), Math.cos(h2 - h1))))
      }
      const target = Math.max(7, SPEED - bend * 30), over = v - target, c = sim.controls
      c.boost = false; c.footBrake = 0; c.lift = 0; c.parked = false; c.handbrake = false
      c.steer = Math.max(-1, Math.min(1, -err * 2.2))
      c.throttle = over < 0 ? Math.min(1, -over * 0.4 + 0.35) : 0
      c.brake = over > 1.5
      return true
    }
    this.driveT0 = performance.now()
  }

  private finish(): void {
    this.phase = 'done'
    // (the car braked to a stop under the results — held there)
    this.host.car.pilot = (_dt, sim) => { const c = sim.controls; c.throttle = 0; c.brake = true; c.steer = 0; c.boost = false; return true }
    const parts = this.parts.filter((p) => p.dts.length > 10).map(summary)
    const all: Part = { name: 'Overall', dts: [], cpu: [], gpu: [], grass: [] }
    for (const p of this.parts) { all.dts.push(...p.dts); all.cpu.push(...p.cpu); all.gpu.push(...p.gpu); all.grass.push(...p.grass) }
    const r: BenchResult = { version: 1, when: new Date().toISOString(), loadS: +this.loadS.toFixed(1), film: this.filmRan, device: this.host.info(), parts, overall: summary(all) }
    ;(window as unknown as { __othBench?: BenchResult }).__othBench = r
    console.log('[benchmark]', JSON.stringify(r))
    this.host.rest()
    this.show(r)
  }

  private show(r: BenchResult): void {
    const d = r.device, o = r.overall
    const row = (p: BenchPart, cls = '') => `<tr class="${cls}"><td>${esc(p.name)}</td><td>${p.fps.toFixed(0)}</td><td>${p.low1.toFixed(0)}</td><td>${p.worstMs.toFixed(0)}</td><td>${p.over50}</td><td>${p.cpuMs.toFixed(1)}</td><td>${p.gpuMs === null ? 'n/a' : p.gpuMs.toFixed(1)}</td></tr>`
    this.el.classList.remove('ob-off')
    this.el.innerHTML = `<div class="ob-card ob-wide"><h2>Benchmark — results</h2>
      <div class="ob-big"><div><b>${o.fps.toFixed(0)}</b><span>average fps</span></div><div><b>${o.low1.toFixed(0)}</b><span>1 % low</span></div><div><b>${o.worstMs.toFixed(0)}</b><span>worst frame, ms</span></div><div><b>${r.loadS.toFixed(0)}</b><span>load, s</span></div></div>
      ${r.film ? '' : '<p class="ob-warn">The opening film did not play — only the drive was measured: not comparable with a full run. Run again.</p>'}
      <table><thead><tr><th>Part</th><th>Avg fps</th><th>1 % low</th><th>Worst ms</th><th>&gt; 50 ms</th><th>CPU ms</th><th>GPU ms</th></tr></thead>
      <tbody>${r.parts.map((p) => row(p)).join('')}${row(o, 'ob-total')}</tbody></table>
      <div class="ob-row"><button class="ob-btn" data-copy>Copy result</button><button class="ob-btn ob-2" data-again>Run again</button><button class="ob-btn ob-2" data-title>Title</button></div>
      <p class="ob-dim">${Object.entries(d).map(([k, v]) => `${esc(k)}: <b>${esc(String(v))}</b>`).join(' · ')}</p>
      <p class="ob-dim">CPU ms: the main thread's time a frame — the game's update and the draw calls' setup. GPU ms: ${o.gpuMs === null ? 'not timed in this run (timing the GPU slows the game itself — <b>?benchmark=gpu</b> runs with it, its fps not comparable)' : 'timed (?benchmark=gpu): this run\'s fps is lower than a plain run\'s'}.
      1 % low: the fps of the slowest 1 % of frames (the 99th-percentile frame time). The screen's refresh rate caps the fps (a 60 Hz screen shows at most 60). Grass thinning was ${o.grassMin < 0.99 ? `on — down to ${(o.grassMin * 100).toFixed(0)} %` : 'not needed'}.</p></div>`
    const q = <T extends HTMLElement>(s: string) => this.el.querySelector<T>(s)!
    q<HTMLButtonElement>('[data-copy]').onclick = async (e) => {
      const b = e.currentTarget as HTMLButtonElement, txt = JSON.stringify(r)
      try { await navigator.clipboard.writeText(txt); b.textContent = 'Copied' } catch { prompt('Copy this:', txt) }
    }
    q<HTMLButtonElement>('[data-again]').onclick = () => location.reload()
    q<HTMLButtonElement>('[data-title]').onclick = () => { location.href = location.pathname }
  }
}

function summary(p: Part): BenchPart {
  const n = p.dts.length, secs = p.dts.reduce((s, v) => s + v, 0) / 1000
  const sorted = p.dts.slice().sort((a, b) => a - b)
  const p99 = sorted[Math.min(n - 1, Math.floor(n * 0.99))] ?? 0
  const mean = (a: number[]) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : NaN)
  return {
    name: p.name, frames: n, seconds: +secs.toFixed(1),
    fps: n / Math.max(1e-6, secs), low1: p99 > 0 ? 1000 / p99 : 0, worstMs: sorted[n - 1] ?? 0, over50: p.dts.filter((v) => v > 50).length,
    cpuMs: mean(p.cpu), gpuMs: p.gpu.length > n * 0.5 ? mean(p.gpu) : null, grassMin: p.grass.length ? Math.min(...p.grass) : 1,
  }
}
/** a polyline as points every 2 m */
function dense(L: [number, number][]): [number, number][] {
  const out: [number, number][] = []
  for (let i = 1; i < L.length; i++) {
    const [ax, az] = L[i - 1], [bx, bz] = L[i], d = Math.hypot(bx - ax, bz - az)
    for (let s = 0; s < d; s += 2) out.push([ax + (bx - ax) * (s / d), az + (bz - az) * (s / d)])
  }
  if (L.length) out.push(L[L.length - 1])
  return out
}
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

const CSS = `
.oth-bench { position: fixed; inset: 0; z-index: 60; display: flex; align-items: center; justify-content: center; background: rgba(5, 5, 7, 0.82); font-family: var(--oh-ui, 'Barlow Condensed', 'Arial Narrow', sans-serif); color: var(--oh-ink, #f4efe6); }
.oth-bench.ob-off { display: none; }
.ob-card { max-width: min(560px, 92vw); padding: 0 0 18px; background: var(--oh-panel, rgba(8, 8, 10, 0.9)); border-left: 4px solid var(--oh-accent, #f2a93b); }
.ob-card.ob-wide { max-width: min(900px, 96vw); max-height: 94vh; overflow: auto; }
.ob-card h2 { margin: 0 0 14px; padding: 8px 18px 6px; background: var(--oh-accent, #f2a93b); color: var(--oh-accent-ink, #120c04); font-family: var(--oh-title, 'Anton', Impact, sans-serif); font-weight: 400; font-size: clamp(22px, 2.6vw, 32px); letter-spacing: 0.04em; text-transform: uppercase; }
.ob-card p { margin: 0 18px 12px; font-size: 18px; line-height: 1.3; }
.ob-warn { color: #ff8a6a; font-weight: 700; }
.ob-dim { color: var(--oh-dim, rgba(244, 239, 230, 0.62)); font-size: 15px !important; }
.ob-btn { margin: 4px 0 0 18px; padding: 8px 22px 6px; border: 0; border-radius: 0; background: var(--oh-accent, #f2a93b); color: var(--oh-accent-ink, #120c04); font-family: var(--oh-title, 'Anton', Impact, sans-serif); font-size: 22px; letter-spacing: 0.05em; text-transform: uppercase; cursor: pointer; }
.ob-btn.ob-2 { background: var(--oh-sel, #f4efe6); color: var(--oh-sel-ink, #0b0b0d); margin-left: 8px; }
.ob-row { display: flex; flex-wrap: wrap; margin: 0 0 12px; }
.ob-big { display: flex; flex-wrap: wrap; gap: 26px; margin: 0 18px 14px; }
.ob-big b { display: block; font-family: var(--oh-title, 'Anton', Impact, sans-serif); font-weight: 400; font-size: 44px; color: var(--oh-accent, #f2a93b); line-height: 1; }
.ob-big span { font-size: 14px; text-transform: uppercase; letter-spacing: 0.06em; color: var(--oh-dim, rgba(244, 239, 230, 0.62)); }
.oth-bench table { margin: 0 18px 12px; border-collapse: collapse; font-size: 16px; min-width: calc(100% - 36px); }
.oth-bench th, .oth-bench td { padding: 4px 10px 3px; text-align: right; border-bottom: 1px solid var(--oh-line, rgba(244, 239, 230, 0.16)); white-space: nowrap; }
.oth-bench th:first-child, .oth-bench td:first-child { text-align: left; }
.oth-bench th { font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; font-size: 13px; color: var(--oh-dim, rgba(244, 239, 230, 0.62)); }
.oth-bench tr.ob-total td { color: var(--oh-accent, #f2a93b); font-weight: 700; border-bottom: 0; }
`
