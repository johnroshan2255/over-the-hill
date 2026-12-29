/**
 * THE START'S THREE CARS (2026-12-27 — the user: "when the user first comes … we ask to select which car, and from those 3
 * he can choose one; once selected one he can't select the others, he can only buy them … first the user will have a camera
 * view only, just look around the cars, and when he touches a car it will show its details … we just need the outer part,
 * and once they select their car then the car will get full things and only then show the helper things"):
 *
 * a new solo game opens on THE BASE (start.ts `base`): the three side by side, their OUTSIDE only (scripts/oth/showcars.mjs);
 * the camera round them — drag, wheel, pinch —; one clicked (or its name; A / D, the arrows) comes near, its card beside it;
 * TAKE THIS CAR (Enter): behind a short black its full model is loaded and given to the player where it stood, the other
 * two are gone — the garage sells them —, and the game begins: the helper with it. The middle one is the game's own car from
 * the load on (so everything built on a car has one), the others drawn as another player's are. Nothing saved till it's done.
 */
import * as GFX from './gfx'
import { carGlance, carWords } from '../ui/Garage'
import { vehicleDef } from '../gameplay/vehicle/catalogue'
import { baseSlot, type StartSpot } from './start'
import { PICK_CARS } from './pickDue'
import './startpick.css'

export interface PickHost {
  camera: GFX.PerspectiveCamera
  base: NonNullable<StartSpot['base']>
  height: (x: number, z: number) => number
  /** half its box (x, y, z — m), car space, the box standing on its wheels */
  half: (k: number) => { x: number; y: number; z: number } | null
  paused: () => boolean
  tick: () => void
  /** The one taken: loaded whole and put where it stands (0 … 1: how far) — false: it wouldn't load, chosen again. */
  take: (k: number, id: string, at: { x: number; z: number; heading: number }, onProgress: (f: number) => void) => Promise<boolean>
  /** One looked at (its card up a moment): its whole model may be fetched now, before it's taken. */
  ready?: (id: string) => void
  /** Given: the black still over it, the game may begin. */
  done: () => void
}

const el = <K extends keyof HTMLElementTagNameMap>(t: K, c: string, kids: (Node | string)[] = []): HTMLElementTagNameMap[K] => { const e = document.createElement(t); e.className = c; e.append(...kids); return e }

export class StartPick {
  readonly slots: { x: number; z: number; heading: number }[]
  sel = -1
  busy = false
  private readonly ui = el('div', 'sp')
  private readonly card = el('div', 'sp-card')
  private readonly veil = el('div', 'sp-veil')
  private readonly tags: HTMLButtonElement[]
  // the camera: round `at`, `yaw` from the way the cars face, eased to what's asked
  private yaw = 0; private pitch = 0.24; private dist = 16
  private yawTo = 0; private pitchTo = 0.24; private distTo = 16
  private readonly at = new GFX.Vector3(); private readonly atTo = new GFX.Vector3()
  private side = 0; private touched = false; private t = 0
  private readonly fingers = new Map<number, { x: number; y: number }>()
  private moved = 0; private pinch = 0
  private readyT = 0
  private readonly v = new GFX.Vector3(); private readonly m = new GFX.Matrix4()

  constructor(private readonly h: PickHost) {
    this.slots = PICK_CARS.map((_, k) => baseSlot(h.base, k - 1))
    this.tags = PICK_CARS.map((id, k) => {
      const b = el('button', 'sp-tag', [vehicleDef(id).name])
      b.addEventListener('click', (e) => { e.stopPropagation(); this.pick(k) })
      return b
    })
    const touch = document.body.classList.contains('touch')
    this.ui.append(el('div', 'sp-head', [el('h2', '', ['Choose your car']), el('p', '', [`${touch ? 'Touch' : 'Click'} a car to see its details · drag to look around`])]), ...this.tags, this.card)
    this.card.addEventListener('pointerdown', (e) => e.stopPropagation())
    for (const b of this.tags) b.addEventListener('pointerdown', (e) => e.stopPropagation())
    this.ui.addEventListener('pointerdown', this.down); this.ui.addEventListener('pointermove', this.move)
    this.ui.addEventListener('pointerup', this.up); this.ui.addEventListener('pointercancel', this.up)
    this.ui.addEventListener('wheel', (e) => { if (!this.card.contains(e.target as Node)) this.zoom(Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * 0.0025)) }, { passive: true })
    document.body.append(this.ui, this.veil)
    document.body.classList.add('oth-pick')
    this.look(); this.at.copy(this.atTo)
    this.update(0)
    requestAnimationFrame(() => this.ui.classList.add('on'))
  }

  /** A key: true — it's the game's (Esc, the pause); every other one is the chooser's while it's up. */
  key(e: KeyboardEvent): boolean {
    if (e.code === 'Escape' || e.code === 'KeyP' || e.code === 'F11' || this.h.paused() || e.ctrlKey || e.metaKey) return true
    if (e.type !== 'keydown' || e.repeat) return false
    if (e.code === 'KeyA' || e.code === 'ArrowLeft') this.step(-1)
    else if (e.code === 'KeyD' || e.code === 'ArrowRight') this.step(1)
    else if (e.code === 'Enter' || e.code === 'Space') { if (this.sel < 0) this.pick(1); else void this.take() }
    return false
  }
  /** The next one to the left / right ON THE SCREEN (seen from the front, the cars' right is the screen's left). */
  step(d: number): void {
    const front = Math.cos(this.yaw) > 0 ? -1 : 1, k = this.sel < 0 ? 1 : this.sel + d * front
    this.pick(Math.max(0, Math.min(this.slots.length - 1, k)))
  }

  pick(k: number): void {
    if (this.busy || k === this.sel) return
    this.sel = k
    this.h.tick()
    this.tags.forEach((b, i) => b.classList.toggle('sel', i === k))
    this.ui.classList.toggle('card', k >= 0)
    clearTimeout(this.readyT)
    if (k >= 0) this.readyT = window.setTimeout(() => this.h.ready?.(PICK_CARS[k]), 350)
    if (k >= 0) {
      const id = PICK_CARS[k], d = vehicleDef(id)
      const take = el('button', 'sp-take', ['Take this car']), all = el('button', '', ['See all three'])
      take.addEventListener('click', () => void this.take())
      all.addEventListener('click', () => this.pick(-1))
      this.card.replaceChildren(el('h3', '', [d.name]), el('p', 'sp-line', [`${d.year} · ${carWords(id)}`]), el('p', 'sp-blurb', [d.blurb]), carGlance(id), take, el('p', 'sp-note', ['You keep one. The other two are sold in the garage.']), el('div', 'sp-turn', [all]))
      this.distTo = 7.4; this.pitchTo = Math.min(this.pitchTo, 0.3)
    } else this.distTo = 16
    this.look()
  }

  async take(): Promise<void> {
    if (this.busy || this.sel < 0) return
    this.busy = true
    const k = this.sel, b = this.card.querySelector<HTMLButtonElement>('.sp-take')!
    b.disabled = true
    clearTimeout(this.readyT)
    // (the download's share while there's one; then what's made of it)
    const say = (f: number) => { b.textContent = f > 0 && f < 1 ? `Getting it ready… ${Math.round(f * 100)}%` : 'Getting it ready…' }
    say(0)
    let ok = false
    try { ok = await this.h.take(k, PICK_CARS[k], this.slots[k], say) } catch (e) { console.error('the start\'s car', e) }
    if (!ok) { this.busy = false; b.disabled = false; b.textContent = 'Could not load it — try again'; this.veil.classList.remove('on'); return }
    this.ui.remove()
    document.body.classList.remove('oth-pick')
    this.h.done()
    // (two frames of play under the black, then up)
    requestAnimationFrame(() => requestAnimationFrame(() => { this.veil.classList.remove('on'); setTimeout(() => this.veil.remove(), 400) }))
  }
  /** The black, before the cars change under it. */
  dark(): Promise<void> { this.veil.classList.add('on'); return new Promise((r) => setTimeout(r, 320)) }

  /** What the camera goes round: the row's middle, or the car chosen. */
  private look(): void {
    const s = this.sel >= 0 ? this.slots[this.sel] : this.h.base
    this.atTo.set(s.x, this.h.height(s.x, s.z) + (this.sel >= 0 ? 0.85 : 0.9), s.z)
  }

  update(dt: number): void {
    this.t += dt
    const e = 1 - Math.exp(-dt * 5), f = 1 - Math.exp(-dt * 12)
    this.at.lerp(this.atTo, e)
    this.dist += (this.distTo - this.dist) * e
    this.yaw += (this.yawTo - this.yaw) * f; this.pitch += (this.pitchTo - this.pitch) * f
    const c = this.h.camera, a = this.h.base.heading, y = this.yaw + (this.touched ? 0 : Math.sin(this.t * 0.25) * 0.22)
    // (yaw 0: before the cars, looking at their noses; + round to their right side)
    const dx = -Math.sin(a) * Math.cos(y) + Math.cos(a) * Math.sin(y), dz = -Math.cos(a) * Math.cos(y) - Math.sin(a) * Math.sin(y)
    // (the card's width: the car in the free part of the screen — as far again from a narrow one)
    const wide = c.aspect, far = this.dist * Math.max(1, 1.5 / wide), cp = Math.cos(this.pitch)
    this.side += ((this.sel >= 0 ? 0.17 : 0) - this.side) * e
    c.position.set(this.at.x + dx * far * cp, this.at.y + Math.sin(this.pitch) * far, this.at.z + dz * far * cp)
    c.position.y = Math.max(c.position.y, this.h.height(c.position.x, c.position.z) + 1.3)
    // (looked at: beside the car, to the camera's right — the car left of the middle)
    const s = this.side * far * Math.min(1.4, wide / 1.6)
    c.lookAt(this.at.x + dz * s, this.at.y, this.at.z - dx * s)
    c.updateMatrixWorld()
    this.m.copy(c.projectionMatrix).multiply(c.matrixWorldInverse)
    this.slots.forEach((q, k) => {
      const half = this.h.half(k), b = this.tags[k]
      this.v.set(q.x, this.h.height(q.x, q.z) + (half ? half.y * 2 : 1.9) + 0.35, q.z).applyMatrix4(this.m)
      const on = !!half && this.v.z < 1 && Math.abs(this.v.x) < 1.1
      b.style.opacity = on ? '' : '0'
      if (on) b.style.transform = `translate(${((this.v.x * 0.5 + 0.5) * innerWidth).toFixed(1)}px, ${((0.5 - this.v.y * 0.5) * innerHeight).toFixed(1)}px) translate(-50%, -100%)`
    })
  }

  /** The car under the pointer (−1: none): the ray against each one's box. */
  hit(px: number, py: number): number {
    const c = this.h.camera, o = c.position
    this.v.set((px / innerWidth) * 2 - 1, 1 - (py / innerHeight) * 2, 0.5).unproject(c).sub(o).normalize()
    let best = -1, bd = Infinity
    this.slots.forEach((q, k) => {
      const h = this.h.half(k)
      if (!h) return
      const cs = Math.cos(q.heading), sn = Math.sin(q.heading), y0 = this.h.height(q.x, q.z), X = o.x - q.x, Z = o.z - q.z
      const O = [X * cs - Z * sn, o.y - y0 - h.y, X * sn + Z * cs], D = [this.v.x * cs - this.v.z * sn, this.v.y, this.v.x * sn + this.v.z * cs], H = [h.x + 0.15, h.y + 0.1, h.z + 0.15]
      let t0 = 0, t1 = 200
      for (let i = 0; i < 3; i++) { const d = Math.abs(D[i]) < 1e-9 ? 1e-9 : D[i], a = (-H[i] - O[i]) / d, b = (H[i] - O[i]) / d; t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b)) }
      if (t0 < t1 && t0 < bd) { bd = t0; best = k }
    })
    return best
  }

  private zoom(k: number): void { this.touched = true; this.distTo = Math.max(5, Math.min(18, this.distTo * k)) }
  private readonly down = (e: PointerEvent) => {
    this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    try { this.ui.setPointerCapture(e.pointerId) } catch { /* (gone already) */ }
    if (this.fingers.size === 1) this.moved = 0
    this.pinch = 0
    this.ui.classList.add('drag')
  }
  private readonly move = (e: PointerEvent) => {
    const f = this.fingers.get(e.pointerId)
    if (!f) {
      const k = e.pointerType === 'mouse' && !this.busy ? this.hit(e.clientX, e.clientY) : -1
      this.ui.classList.toggle('over', k >= 0)
      this.tags.forEach((b, i) => b.classList.toggle('hot', i === k))
      return
    }
    const dx = e.clientX - f.x, dy = e.clientY - f.y
    f.x = e.clientX; f.y = e.clientY
    this.moved += Math.abs(dx) + Math.abs(dy)
    if (this.fingers.size > 1) {
      const [a, b] = [...this.fingers.values()], d = Math.hypot(a.x - b.x, a.y - b.y)
      if (this.pinch) this.zoom(this.pinch / Math.max(1, d))
      this.pinch = d
      return
    }
    if (this.moved > 5) this.touched = true
    // (held to the yard's open side: round behind stand the workshop and the fence)
    this.yawTo = Math.max(-1.25, Math.min(0.8, this.yawTo + dx * 0.006))   // (the way the driving camera turns — ChaseCam)
    this.pitchTo = Math.max(0.04, Math.min(1.1, this.pitchTo + dy * 0.004))
  }
  private readonly up = (e: PointerEvent) => {
    const one = this.fingers.size === 1 && this.fingers.has(e.pointerId)
    this.fingers.delete(e.pointerId)
    this.pinch = 0
    if (!this.fingers.size) this.ui.classList.remove('drag')
    // (a click, not a drag: the car under it)
    if (one && e.type === 'pointerup' && this.moved < 8) { const k = this.hit(e.clientX, e.clientY); if (k >= 0) this.pick(k) }
  }
}
