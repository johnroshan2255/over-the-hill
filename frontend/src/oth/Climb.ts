import * as GFX from './gfx'
import type { Character } from './Character'
import type { Landmark } from './MapData'

/**
 * CLIMBING A TOWER (2026-11-28 — docs/PLAN_explore.md §3, the user: "the map unlocking animation must look like Far
 * Cry 4's"): F at the foot of a fire tower's ladder and he climbs it — the ladder's rungs under his hands and feet (the
 * clips made for these rungs in Blender: scripts/oth/fight.py SET=climb), over the top onto the catwalk, turned to look
 * out over the land; then (main.ts) the survey with the binoculars, the camera's sweep round the tower, the map burning
 * open. F at the top: down again (the ladder, quicker).
 *
 * The tower (Landmarks.ts `tower`, its frame: +z its ladder's face, y from its centre's ground): the ladder's foot at
 * local (0, 0, 2.65), its head at (0, 13, 1.95); rungs 13 / 43 m apart; the deck's top at 13.24. The climber's feet go
 * up from 0.07 m over the foot, his hips 0.30 m back from the rungs — as the clip has them.
 */
const H = 13, RUNG = H / 43
/** (the ladder's cycle, m — two rungs: Remotes plays another's climb by it) */
export const CYCLE = 2 * RUNG
const FOOT_Z = 2.65, HEAD_Z = 1.95, BACK = 0.3, START = 0.0707
/** (the clip's — fight.py LADDER_TOP_UP, LADDER_TOP_ON) over the top: up and on */
const TOP_UP = 13.24 - START - 20 * CYCLE, TOP_ON = 0.45
/** The cycles climbed to the top (20: the clip's over-the-top starts from there) */
const S_TOP = 20 * CYCLE
const UP_SPEED = 1.05, DOWN_SPEED = 1.5

export type ClimbPhase = 'mount' | 'up' | 'over' | 'turn' | 'top' | 'survey' | 'down' | 'done'

/** Where the ladder's foot is (world) and the heading that faces it (the climber's, toward the tower). */
export function ladderFoot(l: Landmark): { x: number; z: number; y: number; heading: number } {
  const w = local(l, 0, FOOT_Z + BACK + 0.45)
  return { x: w.x, z: w.z, y: l.y, heading: faceTower(l) }
}
/** The heading of one who faces the tower from its ladder side (Character: forward −z turned by heading). */
function faceTower(l: Landmark): number { return l.rot }
/** Tower-local (x, z) → world. */
function local(l: Landmark, lx: number, lz: number): { x: number; z: number } {
  const c = Math.cos(l.rot), s = Math.sin(l.rot)
  return { x: l.x + lx * c + lz * s, z: l.z - lx * s + lz * c }
}

export class Climb {
  phase: ClimbPhase = 'mount'
  /** Metres climbed (his feet over the ladder's start). */
  private s = 0
  private t = 0
  private h0 = 0
  /** where he stood as he took hold */
  private readonly from = new GFX.Vector3()
  /** Told when he stands at the top, turned to look out (main.ts: the survey, if the region's still under fog). */
  onTop: (() => void) | null = null
  /** Told when the survey's binoculars are up — the sweep begins (main.ts) — and when it ends. */
  onSurvey: ((stage: 'up' | 'end') => void) | null = null
  /** Told when he's down and on his feet again. */
  onDown: (() => void) | null = null

  constructor(readonly tower: Landmark, private readonly hero: Character) {
    this.h0 = hero.heading
    this.from.set(hero.pos.x, hero.pos.y, hero.pos.z)
    hero.stage(hero.pos.x, hero.pos.y, hero.pos.z, hero.heading)
  }

  /** His place on the ladder at s metres up (world): back from the rungs, the ladder leaning in as it rises. */
  private onLadder(s: number): GFX.Vector3 {
    const y = START + s, z = FOOT_Z + (HEAD_Z - FOOT_Z) * Math.min(1, y / H) + BACK
    const w = local(this.tower, 0, z)
    return new GFX.Vector3(w.x, this.tower.y + y, w.z)
  }

  /** Each frame (main.ts's cut). */
  step(dt: number): void {
    const h = this.hero, l = this.tower
    this.t += dt
    switch (this.phase) {
      case 'mount': {
        // (onto the bottom rungs: from where he stood, a third of a second, longer from further off — the clip faded in at the cycle's start)
        const p = this.onLadder(0), k = Math.min(1, this.t / Math.max(0.35, this.from.distanceTo(p) / 4))
        h.pos.lerpVectors(this.from, p, k)
        h.heading = this.h0 + Math.atan2(Math.sin(faceTower(l) - this.h0), Math.cos(faceTower(l) - this.h0)) * k
        h.scrub('ladder_up', 0, 0.3)
        if (k >= 1) this.go('up')
        break
      }
      case 'up': {
        this.s = Math.min(S_TOP, this.s + UP_SPEED * dt)
        h.pos.copy(this.onLadder(this.s))
        h.heading = faceTower(l)
        h.scrub('ladder_up', this.s / CYCLE)
        if (this.s >= S_TOP) { this.go('over'); h.play('ladder_top', { fade: 0.08, then: () => this.overDone() }) }
        break
      }
      case 'over': break
      case 'turn': {
        // (turned round on the catwalk to look out: his back to the cab)
        const k = Math.min(1, this.t / 0.8), e = k * k * (3 - 2 * k), out = faceTower(l) + Math.PI
        h.heading = this.h0 + Math.atan2(Math.sin(out - this.h0), Math.cos(out - this.h0)) * e
        if (k >= 1) { this.go('top'); this.onTop?.() }
        break
      }
      case 'top': break
      case 'survey': {
        if (this.t > 1.0 && this.t - dt <= 1.0) this.onSurvey?.('up')
        break
      }
      case 'down': {
        this.s = Math.max(0, this.s - DOWN_SPEED * dt)
        h.pos.copy(this.onLadder(this.s))
        h.heading = faceTower(l)
        h.scrub('ladder_down', (S_TOP - this.s) / CYCLE, 0.2)
        if (this.s <= 0) {
          // off the ladder: stepped back clear of its foot (out of its reach — F there would climb again), turned away
          const w = local(l, 0, FOOT_Z + BACK + 2.4)
          this.go('done')
          h.appear(w.x, w.z, faceTower(l) + Math.PI)
          this.onDown?.()
        }
        break
      }
      case 'done': break
    }
  }

  private go(p: ClimbPhase): void { this.phase = p; this.t = 0; this.h0 = this.hero.heading }

  /** Over the top: stood on the catwalk where the clip left him (up and on — toward the tower). */
  private overDone(): void {
    const l = this.tower, h = this.hero, top = this.onLadder(S_TOP)
    const c = Math.cos(l.rot), s = Math.sin(l.rot)
    // (on: toward the tower — its local −z)
    h.stage(top.x - TOP_ON * s, top.y + TOP_UP, top.z - TOP_ON * c, faceTower(l))
    h.play('idle', { fade: 0 })
    this.go('turn')
  }

  /** At the top: the binoculars up, swept over the land (main.ts plays the camera's sweep over it). */
  survey(): void {
    if (this.phase !== 'top') return
    this.go('survey')
    this.hero.play('survey', { fade: 0.3, then: () => { this.hero.play('idle', { fade: 0.4 }); this.go('top'); this.onSurvey?.('end') } })
  }

  /** At the top: down again — turned back to the ladder, the ladder down (quicker than up). */
  down(): void {
    if (this.phase !== 'top') return
    this.s = S_TOP
    this.go('down')
    this.hero.stage(this.hero.pos.x, this.hero.pos.y, this.hero.pos.z, faceTower(this.tower))
  }

  /** Where the deck's middle is (world) — the camera's sweep circles it. */
  get deck(): GFX.Vector3 { return new GFX.Vector3(this.tower.x, this.tower.y + 13.24, this.tower.z) }
  get atTop(): boolean { return this.phase === 'top' }
  /** On the ladder itself (the others see the ladder's clips — pose kind Climb) */
  get onRungs(): boolean { return this.phase === 'mount' || this.phase === 'up' || this.phase === 'down' }
}
