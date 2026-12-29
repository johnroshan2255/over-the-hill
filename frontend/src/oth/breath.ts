/**
 * A BREATH IN A LONG STEP (2026-12-16 — the user: "the initial page gets hung up … make the loading super fast"): the
 * world's build yields between its steps (World.build), but a step itself ran whole — at a low-end PC's pace (CPU ×4)
 * the Wardens' plan 2.9 s, the new sites 2.6 s at once, the page answering nothing. A step that loops calls `breath()`
 * now and then: past `ms` of work since the last yield, it gives the browser a task (input, a frame, the loader's own
 * animation); else it's a resolved promise. The same answer either way — only when the work is done changes.
 */
/** … and one that lets MESSAGES IN first — the workers' answers (2026-12-22): Chrome runs `scheduler.yield`'s continuations
 *  before any of them, so a build that only yielded so left the car's bake waiting for its worker till the world was up. */
export function openTask(): Promise<void> {
  return new Promise<void>((res) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); res() }; c.port2.postMessage(0) })
}
export function nextTask(): Promise<void> {
  const s = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler
  if (s?.yield) return s.yield()
  return openTask()
}

/** A `breath` for one step: yields once `ms` of work has gone by since the last (`?breath=0`: never — the A/B). */
export function breather(ms = 12): () => Promise<void> | null {
  const off = typeof location !== 'undefined' && new URLSearchParams(location.search).get('breath') === '0'
  let t = performance.now()
  return () => {
    if (off || performance.now() - t < ms) return null
    return nextTask().then(() => { t = performance.now() })
  }
}

/**
 * ONE TURN A FRAME FOR ALL THAT GOES ON BEHIND PLAY (2026-12-22 — the user: "when user get to see the game after loading, it
 * must be smooth"; firstlook.mjs): the outland's woods, the marsh, the GPS's obstacles, a car's bake, the map's chart each
 * took its few ms of EVERY frame, side by side — on a slow CPU five of them in one frame, the first seconds at 14–30 fps.
 * Now they queue here: each frame the first in line gets its slice; when it hands back (`await playTurn()` again) and the
 * frame's share (SHARE ms) isn't spent, the next one goes in the same frame — a fast machine loses nothing.
 * `first`: ahead of the others. Resolves with the frame's own time (rAF's). A hidden tab draws no frames: every 250 ms then.
 */
const SHARE = 4
interface Waiting { go: (t: number) => void; first: boolean }
const line: Waiting[] = []
let pumping = false, from = 0, frameT = 0, open = false
/** ONLY WHAT'S `first` GETS A TURN while held (2026-12-29 — the start's car, taken, came 17 s later on a slow CPU: its bake
 *  waited its turn behind the woods, the chart and the GPS): the rest wait where they are. */
let held = false, letGo: ReturnType<typeof setTimeout> | undefined
export function holdTurns(on: boolean): void {
  held = on
  clearTimeout(letGo)
  // (never for good: what's waited on may itself wait on one held)
  if (on) letGo = setTimeout(() => holdTurns(false), 6000)
  else if (line.length) ask()
}
/** ms of a frame these jobs take now (smoothed — SlowCard's question of what makes it slow) */
export let turnMs = 0
let used = 0
function next(): boolean {
  const i = line.findIndex((w) => w.first)
  if (i < 0 && (held || !line.length)) return false
  const w = line.splice(i < 0 ? 0 : i, 1)[0]
  open = true
  w.go(frameT)
  return true
}
function ask(): void {
  if (pumping) return
  pumping = true
  let done = false
  const pump = (t: number) => {
    if (done) return
    done = true
    clearInterval(late)
    pumping = false
    turnMs += (used - turnMs) * 0.1; used = 0
    from = performance.now()
    frameT = t
    // (a turn is its own frame's: a job that ended without handing back, or went off to wait for a file, isn't at work — 2026-12-29:
    //  its last "slice" was counted to whenever the next job came, seconds later, and the figure stood there for good: 67 ms a
    //  frame at 75 fps, SlowCard took the processor for the limit and never helped a slow graphics card)
    open = false
    const went = next()
    if (went || (line.length && !held)) ask()
    else turnMs = 0
  }
  const late = setInterval(() => { if (document.hidden) pump(performance.now()) }, 250)
  requestAnimationFrame(pump)
}
/** The game is shown (main.ts): what's still being made goes by turns from now on (`turnOr`). */
let playing = false
export function playOn(): void { playing = true }
export const turnOr = (loading: () => Promise<void>): Promise<unknown> => (playing ? playTurn() : loading())
export function playTurn(first = false): Promise<number> {
  return new Promise<number>((res) => {
    // (its slice handed back: what's left of this frame's share to whoever waited before it)
    if (open) used = performance.now() - from
    const more = open && line.length > 0 && performance.now() - from < SHARE
    open = false
    if (more) next()
    line.push({ go: res, first })
    ask()
  })
}
