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
