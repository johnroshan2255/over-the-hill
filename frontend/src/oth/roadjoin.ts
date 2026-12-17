import type { Grid, MapMeta } from './MapData'

/**
 * THE DEAD ENDS JOINED (2026-11-30, the user: "several places where the road cuts off in the middle — if a road cuts off
 * there should be something to see, or it must be the end of a mountain like GTA 5's Chiliad, not cut off in a random
 * place. Join the places where it's cut off at random — but make sure two roads don't just go side by side").
 * In the map's loader (mapPrep.ts, its worker — after the narrow ways are laid, before anything is derived from the
 * heights): every END of a valley track or an outland road that is near no other way, no place (a landmark, a shop, a
 * fresh tower, a lake or a pond, an outland place), no bridge, not the map's edge and not a summit (a road up a
 * mountain may end on its top: Chiliad's) is a DEAD END. From each, the cheapest way over the ground onto another road
 * within REACH m (Dijkstra on a 4 m grid):
 *  - each step costs its length × (1 + 6 grade²); a grade over 30 %, ground steeper than 60 %, water, a building's
 *    ground and the map's edge are walls — it will be GRADED (below), so a bank isn't a wall, a cliff is;
 *  - running ALONGSIDE another way (6–26 m from it) costs 3×: a join MEETS a road, it never shadows one (the user's
 *    "side by side");
 *  - it ends on another way's centre line (its own counts only 300 m and more back along it: a loop's two ends).
 * The way found is smoothed (Chaikin, twice), resampled every 8 m and GRADED as the tracks were baked: its profile eased
 * to 16 % at the most (the two roads' own heights at its ends), a level bed across its width, banks back to the land
 * (≤ 1 in 1.2) — refused if that would cut or fill more than 7 m anywhere. It becomes an outland road (painted, the
 * grass and the woods keep off, the GPS routes over it). A dead end no join reaches is left, and reported.
 * Pure: the heights, the water and the ways; no three, no DOM.
 */
export const REACH = 260
const CELL = 4, MAX_GRADE = 0.16, MAX_CUT = 10

export interface JoinPlace { x: number; z: number; r: number }
export interface DeadEnd { x: number; z: number; line: string; joined: boolean; len: number; why?: string }
export interface JoinGround { height(x: number, z: number): number; wet(x: number, z: number): boolean; edge: number }

/** A LOOKOUT at a road's end no join could reach (the user's "something to see" — Wonders.lookout): a deck out over the
 *  brink where the land drops away ahead (rot: the way it looks, radians from +x), else a cairn and a pennant. */
export interface Lookout { x: number; z: number; rot: number; deck: boolean; near: string }

export function planJoins(meta: MapMeta, ground: JoinGround, places: JoinPlace[]): { roads: [number, number][][]; profiles: number[][]; ends: DeadEnd[]; lookouts: Lookout[] } {
  const lines: { id: string; l: [number, number][]; source: boolean }[] = [
    ...meta.trails.lines.map((l, i) => ({ id: `track ${i}`, l, source: true })),
    ...(meta.outland?.trails?.lines ?? []).map((l, i) => ({ id: `road ${i}`, l, source: true })),
    // (the narrow ways: a join may END on one; their own ends lead to a shore, a valley floor, a town — by design)
    ...(meta.paths?.lines ?? []).map((l, i) => ({ id: `way ${i}`, l, source: false })),
  ]
  const H = new Map<number, [number, number, number, number][]>(), key = (i: number, j: number) => i * 100000 + j
  lines.forEach((L, li) => {
    let s = 0
    for (let k = 0; k + 1 < L.l.length; k++) {
      const [ax, az] = L.l[k], [bx, bz] = L.l[k + 1], d = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(d / 4))
      for (let q = 0; q <= n; q++) {
        const x = ax + ((bx - ax) * q) / n, z = az + ((bz - az) * q) / n, kk = key(Math.floor(x / 32), Math.floor(z / 32))
        let a = H.get(kk)
        if (!a) H.set(kk, (a = []))
        a.push([x, z, li, s + (d * q) / n])
      }
      s += d
    }
  })
  const lenOf = lines.map((L) => L.l.reduce((s, q, k) => s + (k ? Math.hypot(q[0] - L.l[k - 1][0], q[1] - L.l[k - 1][1]) : 0), 0))
  const nearest = (x: number, z: number, r: number, ok: (li: number, s: number) => boolean) => {
    let best: [number, number, number, number] | null = null, bd = r
    const ci = Math.floor(x / 32), cj = Math.floor(z / 32), q = Math.ceil(r / 32)
    for (let i = ci - q; i <= ci + q; i++) for (let j = cj - q; j <= cj + q; j++) for (const p of H.get(key(i, j)) ?? []) {
      if (!ok(p[2], p[3])) continue
      const d = Math.hypot(p[0] - x, p[1] - z)
      if (d < bd) { bd = d; best = p }
    }
    return best ? { p: best, d: bd } : null
  }
  const h = ground.height
  const bridges = (meta.bridges ?? []).flatMap((b) => [[b.x0, b.z0], [b.x1, b.z1]] as [number, number][])
  const ring = (x: number, z: number, r: number) => { let s = 0; for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; s += h(x + Math.cos(a) * r, z + Math.sin(a) * r) } return s / 12 }
  const slope = (x: number, z: number) => Math.hypot(h(x + 2, z) - h(x - 2, z), h(x, z + 2) - h(x, z - 2)) / 4
  const roads: [number, number][][] = [], profiles: number[][] = [], ends: DeadEnd[] = [], lookouts: Lookout[] = []
  // (a join already laid is a way too: the next dead end may meet it — added to the hash as it's made)
  const addWay = (l: [number, number][]) => { const li = lines.length; lines.push({ id: `join ${roads.length}`, l, source: false }); lenOf.push(0); for (const [x, z] of l) { const kk = key(Math.floor(x / 32), Math.floor(z / 32)); let a = H.get(kk); if (!a) H.set(kk, (a = [])); a.push([x, z, li, 0]) } }
  const nSources = lines.length
  let lastWhy = ''
  const look = (ex: number, ez: number, back: [number, number]) => {
      let fx = ex - back[0], fz = ez - back[1]
      const fl = Math.hypot(fx, fz) || 1
      fx /= fl; fz /= fl
      if (!lookouts.some((q) => Math.hypot(q.x - ex, q.z - ez) < 120)) {
        const y0 = h(ex, ez)
        let drop = 0
        for (let s = 4; s <= 24; s += 2) drop = Math.max(drop, y0 - h(ex + fx * s, ez + fz * s))
        const near = (meta.landmarks ?? []).map((l) => ({ n: l.name, d: Math.hypot(l.x - ex, l.z - ez) })).sort((a, b) => a.d - b.d)[0]
        lookouts.push({ x: ex, z: ez, rot: Math.atan2(fz, fx), deck: drop > 8, near: near && near.d < 600 ? near.n : '' })
      }
  }
  for (let li = 0; li < nSources; li++) {
    const L = lines[li]
    if (!L.source || L.l.length < 2) continue
    for (const atEnd of [false, true]) {
      const [ex, ez] = atEnd ? L.l[L.l.length - 1] : L.l[0], sEnd = atEnd ? lenOf[li] : 0
      if (nearest(ex, ez, 14, (o, s) => o !== li || Math.abs(s - sEnd) > 30)) continue
      if (places.some((q) => Math.hypot(q.x - ex, q.z - ez) < q.r)) continue
      if (bridges.some(([bx, bz]) => Math.hypot(bx - ex, bz - ez) < 30)) continue
      if (Math.max(Math.abs(ex), Math.abs(ez)) > ground.edge) continue
      // (a SUMMIT: the end of a mountain road — a lookout on it, as where no join reaches: the user, 2026-12-17: "roads can end
      //  if it's a view point")
      if (h(ex, ez) - ring(ex, ez, 60) > 15) { look(ex, ez, atEnd ? L.l[Math.max(0, L.l.length - 3)] : L.l[Math.min(L.l.length - 1, 2)]); continue }
      const dead: DeadEnd = { x: Math.round(ex), z: Math.round(ez), line: L.id, joined: false, len: 0 }
      ends.push(dead)
      const target = (x: number, z: number) => nearest(x, z, 3.5, (o, s) => o !== li || Math.abs(s - sEnd) > 300)
      // (over gentle ground first — the least to cut; only then over the steep)
      let found: [number, number][] | null = null, prof: number[] | null = null
      for (const steep of [0.6, 1.0]) {
        const f = route(ex, ez, li, sEnd, target, steep)
        if (!f) continue
        const p = profile(f)
        if (p) { found = f; prof = p; break }
        dead.why = `more than ${MAX_CUT} m to cut or fill`
      }
      if (!found || !prof) {
        dead.why ??= 'no way over the ground within reach (' + lastWhy + ')'
        // SOMETHING TO SEE where it stops: a lookout — over the brink if the land drops away ahead (its way: the road's
        // last 16 m), else a cairn; none within 120 m of another
        look(ex, ez, atEnd ? L.l[Math.max(0, L.l.length - 3)] : L.l[Math.min(L.l.length - 1, 2)])
        continue
      }
      dead.why = undefined
      dead.joined = true
      dead.len = Math.round(found.reduce((s, q, k) => s + (k ? Math.hypot(q[0] - found[k - 1][0], q[1] - found[k - 1][1]) : 0), 0))
      roads.push(found)
      profiles.push(prof)
      addWay(found)
    }
  }
  return { roads, profiles, ends, lookouts }

  function route(sx: number, sz: number, li: number, sEnd: number, target: (x: number, z: number) => { p: [number, number, number, number]; d: number } | null, steep: number): [number, number][] | null {
    const R = Math.ceil(REACH / CELL), W = 2 * R + 1, N = W * W
    const cost = new Float32Array(N).fill(Infinity), from = new Int32Array(N).fill(-1), done = new Uint8Array(N)
    const blocked = new Uint8Array(N), beside = new Uint8Array(N), hh = new Float32Array(N).fill(NaN)
    const X = (c: number) => sx + ((c % W) - R) * CELL, Z = (c: number) => sz + (Math.floor(c / W) - R) * CELL
    const hAt = (c: number) => (Number.isNaN(hh[c]) ? (hh[c] = h(X(c), Z(c))) : hh[c])
    const open = (c: number) => {
      if (!blocked[c]) {
        const x = X(c), z = Z(c)
        const why = Math.max(Math.abs(x), Math.abs(z)) > ground.edge + 60 ? 'edge' : ground.wet(x, z) ? 'water' : slope(x, z) > steep ? 'steep'
          : places.some((q) => q.r > 12 && Math.hypot(q.x - x, q.z - z) < q.r * 0.55) ? 'place' : bridges.some(([bx, bz]) => Math.hypot(bx - x, bz - z) < 12) ? 'bridge' : ''
        if (why) walls[why] = (walls[why] ?? 0) + 1
        blocked[c] = why ? 2 : 1
      }
      return blocked[c] === 1
    }
    const dear = (c: number) => {
      if (!beside[c]) { const by = nearest(X(c), Z(c), 26, (o, s) => o !== li || Math.abs(s - sEnd) > 40); beside[c] = by && by.d > 6 ? 3 : 1 }
      return beside[c]
    }
    const heap: [number, number][] = []
    const push = (c: number, k: number) => { heap.push([k, c]); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p } }
    const pop = () => { const top = heap[0], last = heap.pop()!; if (heap.length) { heap[0] = last; let i = 0; for (;;) { const a = 2 * i + 1, b = a + 1; let s = i; if (a < heap.length && heap[a][0] < heap[s][0]) s = a; if (b < heap.length && heap[b][0] < heap[s][0]) s = b; if (s === i) break; [heap[s], heap[i]] = [heap[i], heap[s]]; i = s } } return top }
    const start = R * W + R, walls: Record<string, number> = {}
    let seen = 0
    cost[start] = 0
    push(start, 0)
    let goal = -1
    while (heap.length) {
      const [k, c] = pop()
      if (done[c] || k > cost[c]) continue
      done[c] = 1
      seen++
      const x = X(c), z = Z(c)
      if (k > 0 && Math.hypot(x - sx, z - sz) > 16 && target(x, z)) { goal = c; break }
      const ci = c % W, cj = Math.floor(c / W), hc = hAt(c)
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue
        const ni = ci + di, nj = cj + dj
        if (ni < 0 || nj < 0 || ni >= W || nj >= W) continue
        const nc = nj * W + ni
        if (done[nc] || !open(nc)) continue
        const len = CELL * Math.hypot(di, dj), g = Math.abs(hAt(nc) - hc) / len
        if (g > 0.4) { walls.grade = (walls.grade ?? 0) + 1; continue }
        const nk = k + len * (1 + 6 * g * g) * dear(nc)
        if (nk < cost[nc]) { cost[nc] = nk; from[nc] = c; push(nc, nk) }
      }
    }
    if (goal < 0) { lastWhy = 'explored ' + seen + ' cells; refused: ' + Object.entries(walls).map(([k, v]) => k + ' ' + v).join(', '); return null }
    const pts: [number, number][] = []
    for (let c = goal; c !== -1; c = from[c]) pts.push([X(c), Z(c)])
    pts.reverse()
    const t = target(X(goal), Z(goal))!
    pts[0] = [sx, sz]
    pts[pts.length - 1] = [t.p[0], t.p[1]]
    let line = pts
    for (let it = 0; it < 2; it++) {
      const o: [number, number][] = [line[0]]
      for (let i = 0; i + 1 < line.length; i++) { const [ax, az] = line[i], [bx, bz] = line[i + 1]; o.push([ax * 0.75 + bx * 0.25, az * 0.75 + bz * 0.25], [ax * 0.25 + bx * 0.75, az * 0.25 + bz * 0.75]) }
      o.push(line[line.length - 1])
      line = o
    }
    const out: [number, number][] = [line[0]]
    let acc = 0
    for (let i = 1; i < line.length; i++) {
      acc += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1])
      if (acc >= 8 || i === line.length - 1) { out.push(line[i]); acc = 0 }
    }
    return out.length >= 2 ? out.map(([x, z]) => [Math.round(x * 10) / 10, Math.round(z * 10) / 10] as [number, number]) : null
  }

  /** The road's profile along the join: the ground's, eased to MAX_GRADE (both ends held: the roads they meet) and
   *  smoothed — null when it would stand more than MAX_CUT m off the ground anywhere. */
  function profile(L: [number, number][]): number[] | null {
    const n = L.length, s = [0]
    for (let i = 1; i < n; i++) s.push(s[i - 1] + Math.hypot(L[i][0] - L[i - 1][0], L[i][1] - L[i - 1][1]))
    const g = L.map(([x, z]) => h(x, z))
    let y = [...g]
    for (let pass = 0; pass < 40; pass++) {
      // (the grade capped both ways, the ends held; then a light smoothing — till it settles)
      for (let i = 1; i < n - 1; i++) { const lo = y[i - 1] - MAX_GRADE * (s[i] - s[i - 1]), hi = y[i - 1] + MAX_GRADE * (s[i] - s[i - 1]); y[i] = Math.min(hi, Math.max(lo, y[i])) }
      for (let i = n - 2; i > 0; i--) { const lo = y[i + 1] - MAX_GRADE * (s[i + 1] - s[i]), hi = y[i + 1] + MAX_GRADE * (s[i + 1] - s[i]); y[i] = Math.min(hi, Math.max(lo, y[i])) }
      const z = [...y]
      for (let i = 1; i < n - 1; i++) z[i] = 0.25 * y[i - 1] + 0.5 * y[i] + 0.25 * y[i + 1]
      y = z
    }
    // (the last step onto each end can't be more than the cap either — the ends are the roads' own heights)
    for (let i = 1; i < n; i++) if (Math.abs(y[i] - y[i - 1]) > (MAX_GRADE + 0.04) * (s[i] - s[i - 1])) return null
    for (let i = 0; i < n; i++) if (Math.abs(y[i] - g[i]) > MAX_CUT) return null
    return y
  }
}

/** THE JOINS GRADED into a height grid (raw 16-bit and its floats — both, as carveBeds): within the road's half width
 *  + 0.6 m the bed at the profile; beyond, a bank easing back to the land over 1.2 × the cut or fill (+ 2 m). `inside`
 *  says which nodes this grid owns (the box's for the box's grid, the rest for the world's). */
export function gradeJoins(roads: [number, number][][], profiles: number[][], hw: number, g: Grid, raw: Uint16Array, H: Float32Array, inside: (x: number, z: number) => boolean): number {
  const n = g.n, k = 65535 / g.range, want = new Map<number, [number, number, number]>() // node → [target, weight, distance]
  for (let r = 0; r < roads.length; r++) {
    const L = roads[r], P = profiles[r]
    for (let i = 0; i + 1 < L.length; i++) {
      const [ax, az] = L[i], [bx, bz] = L[i + 1], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1e-9
      const cutMax = Math.max(Math.abs(P[i] - sampleH(g, H, ax, az)), Math.abs(P[i + 1] - sampleH(g, H, bx, bz)))
      const reach = hw + 0.6 + 2 + 1.2 * cutMax
      const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - reach - g.origin) / g.step)), i1 = Math.min(n - 1, Math.ceil((Math.max(ax, bx) + reach - g.origin) / g.step))
      const j0 = Math.max(0, Math.floor((Math.min(az, bz) - reach - g.origin) / g.step)), j1 = Math.min(n - 1, Math.ceil((Math.max(az, bz) + reach - g.origin) / g.step))
      for (let j = j0; j <= j1; j++) for (let ii = i0; ii <= i1; ii++) {
        const x = g.origin + ii * g.step, z = g.origin + j * g.step
        if (!inside(x, z)) continue
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)), d = Math.hypot(x - ax - t * dx, z - az - t * dz)
        if (d > reach) continue
        const y = P[i] + (P[i + 1] - P[i]) * t
        const u = Math.max(0, Math.min(1, (d - hw - 0.6) / (reach - hw - 0.6))), w = 1 - u * u * (3 - 2 * u) // (1 on the bed … 0 at the bank's foot)
        const q = j * n + ii, was = want.get(q)
        // (two stretches of one road both over a node — a bend's legs side by side: the NEAREST one's bed. 2026-12-08:
        //  the first one's kept, road 70's S-bend had a 0.9 m step in 2 m across it — trackdrive.mjs SET=outland, 41 %)
        if (!was || w > was[1] || (w === was[1] && d < was[2])) want.set(q, [y, w, d])
      }
    }
  }
  for (const [q, [y, w]] of want) {
    const t = H[q] + (y - H[q]) * w
    raw[q] = Math.max(0, Math.min(65535, Math.round((t - g.min) * k)))
    H[q] = raw[q] / k + g.min
  }
  return want.size
}

function sampleH(g: Grid, H: Float32Array, x: number, z: number): number {
  const n = g.n
  let fx = (x - g.origin) / g.step, fz = (z - g.origin) / g.step
  fx = fx < 0 ? 0 : fx > n - 1.0001 ? n - 1.0001 : fx
  fz = fz < 0 ? 0 : fz > n - 1.0001 ? n - 1.0001 : fz
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, a = j * n + i
  return (H[a] * (1 - u) + H[a + 1] * u) * (1 - v) + (H[a + n] * (1 - u) + H[a + n + 1] * u) * v
}
