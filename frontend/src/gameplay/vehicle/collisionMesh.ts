/**
 * A CAR'S COLLISION MESH (2026-12-06 — the user's video: 143 fps down to 10–50 on foot against the parked car; "it can
 * happen with all kinds of colliders, even two cars colliding — check all and fix all"). The car's collider was its
 * exact render mesh: 12 000 – 33 000 triangles. Everything that touched it paid for them — the walkers' controller
 * sweeping its capsule along the side (2.8 ms a frame here, 15× the open ground), another car pushing it (1.4 ms a frame
 * of physics, 17×), a rock it leant on — and a slow frame steps the physics more to catch up (PhysicsWorld.advance):
 * on a phone the frame ran away to 85 ms (scripts/harness/collidecost.mjs).
 *
 * The SAME SHAPE, FEWER TRIANGLES — meshoptimizer's simplifier (quadric edge collapse; MIT, a dependency since then),
 * the mesh welded first: a flat panel needs few triangles, a curve keeps its own. Its error held to 1 cm of the real
 * surface, raised (×1.5) only while the mesh is still over `max` triangles, and never past 5 cm: the garage's cars
 * settle at ~2 000 within 3.4 – 5.1 cm; the offroader at ~4 000 within 5.1 cm (its many small parts — grille bars,
 * bolts — floor it there whatever the error; 32 630 before). (lastError; `scripts/harness/collidecost.mjs`.) Never seen (it isn't drawn), never felt in
 * a crash or a shove. Built once per model, kept with it (loadModels `collider`). The simplifier (a 56 KB module)
 * is fetched with the first car (`collisionReady`, loadVehicle) — never in the first download's way; not ready (a
 * failed fetch): vertex clustering instead, coarser.
 */
type Simplifier = typeof import('meshoptimizer/simplifier').MeshoptSimplifier
let S: Simplifier | null = null
let asked: Promise<void> | null = null
/** The simplifier fetched and started (once; a failure is let be — clustering stands in). */
export function collisionReady(): Promise<void> {
  return (asked ??= import('meshoptimizer/simplifier').then(async (m) => { await m.MeshoptSimplifier.ready; S = m.MeshoptSimplifier }).catch(() => {}))
}
/** (the harness) what the last mesh came to: its error (m) — how far its surface may lie from the real one — and how */
export let lastError = 0
export let lastHow: 'kept' | 'simplified' | 'clustered' = 'kept'

export function collisionMesh(tris: Float32Array, max = 2000): Float32Array {
  if (tris.length / 9 <= max) { lastError = 0; lastHow = 'kept'; return tris }
  if (!S) {
    let cell = 0.03, out = cluster(tris, cell)
    while (out.length / 9 > max && cell < 0.3) { cell *= 1.25; out = cluster(tris, cell) }
    lastError = cell / 2; lastHow = 'clustered'
    return out
  }
  // WELDED: the soup's corners that are one point (to 0.1 mm) made one vertex — the simplifier walks edges
  // (a number for the key, not a string: ±10 m in 0.1 mm steps on each axis — 2·10⁵ each, under 2⁵³ together)
  const n = tris.length / 3, of = new Map<number, number>(), idx = new Uint32Array(n), pos: number[] = []
  for (let v = 0; v < n; v++) {
    const x = tris[v * 3], y = tris[v * 3 + 1], z = tris[v * 3 + 2]
    const k = ((Math.round(x * 1e4) + 1e5) * 2e5 + (Math.round(y * 1e4) + 1e5)) * 2e5 + (Math.round(z * 1e4) + 1e5)
    let i = of.get(k)
    if (i === undefined) { i = pos.length / 3; of.set(k, i); pos.push(x, y, z) }
    idx[v] = i
  }
  const P = new Float32Array(pos)
  let err = 0.01, out = S.simplify(idx, P, 3, max * 3, err, ['ErrorAbsolute'])[0]
  while (out.length / 3 > max && err < 0.05) { err *= 1.5; out = S.simplify(idx, P, 3, max * 3, err, ['ErrorAbsolute'])[0] }
  const soup = new Float32Array(out.length * 3)
  for (let i = 0; i < out.length; i++) { const j = out[i] * 3; soup[i * 3] = P[j]; soup[i * 3 + 1] = P[j + 1]; soup[i * 3 + 2] = P[j + 2] }
  lastError = err; lastHow = 'simplified'
  return soup
}

function cluster(tris: Float32Array, cell: number): Float32Array {
  const n = tris.length / 3, inv = 1 / cell
  const of = new Map<number, number>(), id = new Int32Array(n)
  const sum: number[] = []
  for (let v = 0; v < n; v++) {
    const x = tris[v * 3], y = tris[v * 3 + 1], z = tris[v * 3 + 2]
    // (cells within ±1 000 of the car's origin — ±30 m at the finest: a car is never that big)
    const k = ((Math.floor(x * inv) + 1024) * 2048 + (Math.floor(y * inv) + 1024)) * 2048 + (Math.floor(z * inv) + 1024)
    let c = of.get(k)
    if (c === undefined) { c = of.size; of.set(k, c); sum.push(0, 0, 0, 0) }
    id[v] = c
    sum[c * 4] += x; sum[c * 4 + 1] += y; sum[c * 4 + 2] += z; sum[c * 4 + 3]++
  }
  const seen = new Set<number>(), keep: number[] = [], C = of.size
  for (let t = 0; t < n; t += 3) {
    const a = id[t], b = id[t + 1], c = id[t + 2]
    if (a === b || b === c || a === c) continue
    // (the same three cells either way round: once)
    const lo = Math.min(a, b, c), hi = Math.max(a, b, c), mid = a + b + c - lo - hi
    const key = (lo * C + mid) * C + hi
    if (seen.has(key)) continue
    seen.add(key)
    keep.push(a, b, c)
  }
  const out = new Float32Array(keep.length * 3)
  for (let i = 0; i < keep.length; i++) {
    const c = keep[i], w = sum[c * 4 + 3]
    out[i * 3] = sum[c * 4] / w; out[i * 3 + 1] = sum[c * 4 + 1] / w; out[i * 3 + 2] = sum[c * 4 + 2] / w
  }
  return out
}
