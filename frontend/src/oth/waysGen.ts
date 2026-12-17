/**
 * THE WAYS MADE (a developer's tool, never in the game's bundle: imported by hand in the dev server's page —
 * `const g = await import('/src/oth/waysGen.ts'); g.shelves(__oth.world.map)` …): the points of ways.ts's shelf roads
 * along lakes and its ghat roads up hills, from the map as it is drawn. Their output goes into waysData.ts.
 */
import type { MapData } from './MapData'

type M = MapData & { meta: any }
const r1 = (v: number) => Math.round(v * 10) / 10

/** A lake's waterline radius at angle a (rad), from its middle — the first ground over its level, marching out. */
function waterR(map: M, cx: number, cz: number, level: number, a: number, max: number): number {
  const c = Math.cos(a), s = Math.sin(a)
  for (let r = 4; r < max; r += 1) if (map.height(cx + c * r, cz + s * r) > level + 0.05) return r
  return -1
}
/** The nearest road point (any road) to x, z and its distance. */
function nearRoad(map: M, x: number, z: number, skip?: (q: number[]) => boolean): { d: number; q: number[] | null } {
  let d = 1e9, q: number[] | null = null
  const lines = [...(map.meta.outland?.trails?.lines ?? []), ...(map.meta.trails?.lines ?? [])]
  for (const L of lines) for (const p of L) { if (skip?.(p)) continue; const e = (p[0] - x) ** 2 + (p[1] - z) ** 2; if (e < d) { d = e; q = p } }
  return { d: Math.sqrt(d), q }
}

/** THE SHELF along a lake: an arc of its shore `span` degrees long, off`m in from the waterline, lift m over the water;
 *  the arc where the land behind the water rises most (rocky) or gently (grassy). */
export function shelf(map: M, L: { x: number; z: number; level: number; r: number }, o: { rocky: boolean; span?: number; off?: number; lift?: number; name?: string; at?: number; lip?: number; rough?: number; hw?: number }) {
  const span = o.span ?? 100, off = o.off ?? 7, lift = o.lift ?? 1.8
  const R: number[] = [], rise: number[] = []
  for (let d = 0; d < 360; d += 5) {
    const a = (d * Math.PI) / 180, r = waterR(map, L.x, L.z, L.level, a, L.r * 2.2)
    R.push(r)
    rise.push(r < 0 ? -99 : map.height(L.x + Math.cos(a) * (r + 30), L.z + Math.sin(a) * (r + 30)) - L.level)
  }
  // the best window: every angle's waterline found, no road within 14 m of the shelf, the rise in its band
  const want = o.rocky ? [5, 30] : [1.2, 7], n = span / 5
  let best = -1e9, b0 = -1
  for (let s = 0; s < 72; s++) {
    let sc = 0, ok = true
    for (let k = 0; k <= n; k++) {
      const i = (s + k) % 72, r = R[i], a = ((s + k) * 5 * Math.PI) / 180
      if (r < 0) { ok = false; break }
      const x = L.x + Math.cos(a) * (r + off), z = L.z + Math.sin(a) * (r + off)
      if (k > 1 && k < n - 1 && nearRoad(map, x, z).d < 14) { ok = false; break }
      const v = rise[i]
      sc += v < want[0] ? -(want[0] - v) * 2 : v > want[1] ? -(v - want[1]) : v
    }
    if (ok && sc > best) { best = sc; b0 = s }
  }
  if (o.at !== undefined) b0 = Math.round(o.at / 5)
  if (b0 < 0) return null
  // the radii smoothed, a point every ~8 m
  const rs = (i: number) => { let t = 0, c = 0; for (let k = -2; k <= 2; k++) { const v = R[(i + k + 72) % 72]; if (v > 0) { t += v; c++ } } return t / c }
  const pts: number[][] = []
  const a0 = b0 * 5, a1 = a0 + span, rm = rs(b0 + n / 2) + off, step = Math.max(2, ((8 / rm) * 180) / Math.PI)
  for (let d = a0; d <= a1 + 1e-6; d += step) {
    const f = (d - a0) / 5, i = Math.floor(f), t = f - i, r = rs(b0 + i) * (1 - t) + rs(b0 + i + 1) * t + off, a = (d * Math.PI) / 180
    const e = Math.min(d - a0, a1 - d) < step * 1.5 ? 0 : (o.lip ?? -1)
    pts.push([r1(L.x + Math.cos(a) * r), r1(L.z + Math.sin(a) * r), r1(L.level + lift), e])
  }
  return { name: o.name, rough: o.rough ?? 1, rock: o.rocky, ...(o.hw ? { hw: o.hw, road: false } : {}), pts, score: Math.round(best) }
}

/** THE GHAT ROAD from (x0, z0) — a road's point — up to (x1, z1), a hill's top: A* over a 4 m lattice, a step's cost its
 *  length and more and more over a ~11 % grade (switchbacks come of it), never under water; smoothed, its surface the
 *  ground's eased and held to 12 %; its lip on the side the ground falls away. */
export function ghat(map: M, x0: number, z0: number, x1: number, z1: number, o: GO = {}): ReturnType<typeof ghat1> {
  // (its legs ≥ 12 m apart — a way that comes back near itself (a loop over its own road, switchbacks stacked) tried
  //  again a little steeper: fewer turns)
  for (let gr = o.grade ?? 0.11; ; gr += 0.02) {
    const w = ghat1(map, x0, z0, x1, z1, { ...o, grade: gr })
    if (!w || gr >= 0.149 || selfNear(w.pts) >= 12) return w
  }
}
/** The nearest two points of a line come that are ≥ 45 m apart along it. */
export function selfNear(P: number[][]): number {
  const s = [0]; for (let i = 1; i < P.length; i++) s.push(s[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]))
  let mn = 1e9
  for (let i = 0; i < P.length; i++) for (let k = i + 1; k < P.length; k++) { if (s[k] - s[i] < 45) continue; const d = Math.hypot(P[k][0] - P[i][0], P[k][1] - P[i][1]); if (d < mn) mn = d }
  return mn
}
type GO = { name?: string; rocky?: boolean; grade?: number; rough?: number; avoid?: number[][]; /** a cell's cost × (1: as it is) */ cell?: (x: number, z: number) => number; /** the far end held to the ground too (another road) */ pinEnd?: boolean; hw?: number; pad?: number }
function ghat1(map: M, x0: number, z0: number, x1: number, z1: number, o: GO = {}) {
  const G = 4, pad = o.pad ?? 220, gmax = o.grade ?? 0.11
  const bx0 = Math.min(x0, x1) - pad, bz0 = Math.min(z0, z1) - pad, W = Math.ceil((Math.abs(x1 - x0) + 2 * pad) / G), H = Math.ceil((Math.abs(z1 - z0) + 2 * pad) / G)
  const hg = new Float32Array(W * H), wet = new Uint8Array(W * H), ck = new Float32Array(W * H).fill(1)
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const x = bx0 + i * G, z = bz0 + j * G
    hg[j * W + i] = map.height(x, z)
    if (o.cell) ck[j * W + i] = o.cell(x, z)
    wet[j * W + i] = (map as any).waterAt?.(x, z) != null || (map as any).wetZone?.(x, z) > 0.3 ? 1 : 0
  }
  const id = (x: number, z: number) => Math.round((z - bz0) / G) * W + Math.round((x - bx0) / G)
  // (other roads kept off — a way along one would cut it to its own level — but where it starts)
  const nearR = new Uint8Array(W * H)
  for (const L of [...(map.meta.outland?.trails?.lines ?? []), ...(map.meta.trails?.lines ?? [])]) for (const p of L) {
    const ci = Math.round((p[0] - bx0) / G), cj = Math.round((p[1] - bz0) / G)
    if (ci < -3 || cj < -3 || ci > W + 3 || cj > H + 3 || Math.hypot(p[0] - x0, p[1] - z0) < 40) continue
    for (let dj = -3; dj <= 3; dj++) for (let di = -3; di <= 3; di++) { const i = ci + di, j = cj + dj; if (i >= 0 && j >= 0 && i < W && j < H) nearR[j * W + i] = 1 }
  }
  // (… and a line to keep off — a shelf joined at its end: the way in not along the shelf itself — but near its end)
  for (const p of o.avoid ?? []) {
    if (Math.hypot(p[0] - x1, p[1] - z1) < 30) continue
    const ci = Math.round((p[0] - bx0) / G), cj = Math.round((p[1] - bz0) / G)
    for (let dj = -3; dj <= 3; dj++) for (let di = -3; di <= 3; di++) { const i = ci + di, j = cj + dj; if (i >= 0 && j >= 0 && i < W && j < H) nearR[j * W + i] = 1 }
  }
  const s0 = id(x0, z0), s1 = id(x1, z1)
  const N: number[][] = []
  for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) if ((di || dj) && (Math.abs(di) === 2 || Math.abs(dj) === 2 ? (Math.abs(di) + Math.abs(dj)) % 2 === 1 : true)) N.push([di, dj, Math.hypot(di, dj) * G])
  // A HEADING IN THE STATE (2026-12-17 — the tour rolled on the first passes: on steep ground the path zigzagged, its
  // legs 4–9 m apart, the 6.4 m roads overlapping into a staircase): sixteen headings, a step turns at most one (22.5°)
  // — a hairpin's radius ≥ ~10 m, its legs ~20 m apart
  N.sort((p, q) => Math.atan2(p[1], p[0]) - Math.atan2(q[1], q[0]))
  const NH = N.length, S = W * H * NH
  const cost = new Float32Array(S).fill(Infinity), from = new Int32Array(S).fill(-1)
  const hp: number[] = [], hn: number[] = []
  const push = (f: number, v: number) => { hp.push(f); hn.push(v); let i = hp.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (hp[p] <= hp[i]) break; [hp[p], hp[i]] = [hp[i], hp[p]]; [hn[p], hn[i]] = [hn[i], hn[p]]; i = p } }
  const pop = () => { const v = hn[0], lf = hp.pop()!, ln = hn.pop()!; if (hp.length) { hp[0] = lf; hn[0] = ln; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < hp.length && hp[l] < hp[m]) m = l; if (r < hp.length && hp[r] < hp[m]) m = r; if (m === i) break; [hp[m], hp[i]] = [hp[i], hp[m]]; [hn[m], hn[i]] = [hn[i], hn[m]]; i = m } } return v }
  const ex = s1 % W, ez = Math.floor(s1 / W)
  const closed = new Uint8Array(S)
  for (let h = 0; h < NH; h++) { cost[s0 * NH + h] = 0; push(0, s0 * NH + h) }
  let it = 0, goal = -1
  while (hp.length && it++ < 3e7) {
    const st = pop()
    if (closed[st]) continue
    closed[st] = 1
    const v = Math.floor(st / NH), h0 = st % NH
    if (v === s1) { goal = st; break }
    const vi = v % W, vj = Math.floor(v / W), cv = cost[st]
    for (let dh = -1; dh <= 1; dh++) {
      const h = (h0 + dh + NH) % NH, [di, dj, len] = N[h]
      const i = vi + di, j = vj + dj
      if (i < 1 || j < 1 || i >= W - 1 || j >= H - 1) continue
      const u = j * W + i
      if (wet[u]) continue
      const gr = Math.abs(hg[u] - hg[v]) / len
      const sx = (hg[u + 1] - hg[u - 1]) / (2 * G), sz = (hg[u + W] - hg[u - W]) / (2 * G), side = Math.abs(-sz * di + sx * dj) / Math.hypot(di, dj)
      let c = len * (1 + Math.max(0, side - 0.35) * 3 + (dh ? 0.04 : 0)) * (nearR[u] ? 6 : 1) * ck[u]
      if (gr > gmax) c += len * (40 + ((gr - gmax) * 120) ** 2)
      const nc = cv + c, us = u * NH + h
      if (nc < cost[us]) { cost[us] = nc; from[us] = st; push(nc + Math.hypot(i - ex, j - ez) * G, us) }
    }
  }
  if (goal < 0) { ;(globalThis as any).__ghatFail = { it, W, H }; return null }
  let path: number[][] = []
  for (let st = goal; st >= 0; st = from[st]) { const v = Math.floor(st / NH); path.push([bx0 + (v % W) * G, bz0 + Math.floor(v / W) * G]); if (from[st] < 0) break }
  path.reverse()
  path[0] = [x0, z0]
  // smoothed (Chaikin ×3), a point every ~6 m
  for (let k = 0; k < 3; k++) { const q: number[][] = [path[0]]; for (let i = 0; i + 1 < path.length; i++) { const a = path[i], b = path[i + 1]; q.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]) } q.push(path[path.length - 1]); path = q }
  const pts: number[][] = [path[0]]
  for (let i = 1; i < path.length; i++) { const l = pts[pts.length - 1]; if (Math.hypot(path[i][0] - l[0], path[i][1] - l[1]) >= 6 || i === path.length - 1) pts.push(path[i]) }
  // its surface: the ground eased over ~30 m, then held to 12 % both ways
  const g = pts.map((p) => map.height(p[0], p[1]))
  const sAt = [0]; for (let i = 1; i < pts.length; i++) sAt.push(sAt[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]))
  let y = g.map((_, i) => { let t = 0, c = 0; for (let k = 0; k < pts.length; k++) if (Math.abs(sAt[k] - sAt[i]) < 15) { t += g[k]; c++ } return t / c })
  y[0] = g[0]
  const last = y.length - 1
  if (o.pinEnd) y[last] = g[last]
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 1; i < y.length; i++) { const d = sAt[i] - sAt[i - 1]; y[i] = Math.max(y[i - 1] - 0.12 * d, Math.min(y[i - 1] + 0.12 * d, y[i])) }
    for (let i = y.length - 2; i > 0; i--) { const d = sAt[i + 1] - sAt[i]; y[i] = Math.max(y[i + 1] - 0.12 * d, Math.min(y[i + 1] + 0.12 * d, y[i])) }
    y[0] = g[0]
    if (o.pinEnd) y[last] = g[last]
  }
  // the lip on the low side: the ground 10 m either side of the way
  const lip = pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], ux = b[0] - a[0], uz = b[1] - a[1], l = Math.hypot(ux, uz) || 1
    const nx = -uz / l, nz = ux / l, hl = map.height(p[0] + nx * 10, p[1] + nz * 10), hr = map.height(p[0] - nx * 10, p[1] - nz * 10)
    return Math.abs(hl - hr) < 1.5 ? 0 : hl < hr ? -1 : 1
  })
  // (… eased: no lip flicking side to side)
  const lp = lip.map((_, i) => { let t = 0; for (let k = -2; k <= 2; k++) t += lip[Math.max(0, Math.min(lip.length - 1, i + k))]; return Math.round(t / 5) })
  const out = pts.map((p, i) => [r1(p[0]), r1(p[1]), r1(y[i]), i < 2 || i > pts.length - 3 ? 0 : lp[i]])
  return { name: o.name, rough: o.rough ?? 0, rock: o.rocky ?? true, ...(o.hw ? { hw: o.hw } : {}), pts: out, len: Math.round(sAt[sAt.length - 1]), climb: Math.round(y[y.length - 1] - y[0]) }
}

/** HILLTOPS for ghat roads: the far grid's local tops 70 … 260 m over the nearest road point 300 … 900 m off, no two
 *  within 900 m — the best (the most climb) first. */
export function hilltops(map: M, o: { box?: boolean; count?: number } = {}) {
  const f = (map as any).far, step = 32, half = map.meta.outland?.play ?? 6000, out: number[][] = []
  for (let z = -half + 200; z < half - 200; z += step) for (let x = -half + 200; x < half - 200; x += step) {
    if (Math.max(Math.abs(x), Math.abs(z)) > half - 450) continue   // (well inside the edge's line — Edge.ts: play − 40)
    const inBox = (map as any).inBox(x, z)
    if (!!o.box !== inBox) continue
    const h = map.height(x, z)
    let top = true
    for (let k = 0; k < 8 && top; k++) { const a = (k * Math.PI) / 4; if (map.height(x + Math.cos(a) * 48, z + Math.sin(a) * 48) > h) top = false }
    if (!top) continue
    const r = nearRoad(map, x, z)
    if (!r.q || r.d < 300 || r.d > 900) continue
    const climb = h - map.height(r.q[0], r.q[1])
    if (climb < 70 || climb > 260) continue
    out.push([x, z, Math.round(climb), r.q[0], r.q[1]])
  }
  void f
  out.sort((a, b) => b[2] - a[2])
  const pick: number[][] = []
  for (const p of out) if (pick.every((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) > 900)) pick.push(p)
  return pick.slice(0, o.count ?? 12)
}

/** A SHELF JOINED AT BOTH ENDS: a road from the nearest other road to each end (ghat's routing), the three one way —
 *  its surface held to 12 % across the joints (the shelf's own level kept). */
export function joinShelf(map: M, w: { pts: number[][]; name?: string; rough: number; rock: boolean }) {
  const P = w.pts, out: number[][] = []
  const seg = (end: number[]) => {
    const { q, d } = nearRoad(map, end[0], end[1])
    if (!q || d < 14) return null
    const g = ghat(map, q[0], q[1], end[0], end[1], { rocky: w.rock, grade: 0.12, avoid: P })
    return g && g.len < 600 ? g.pts.slice(0, -1) : null   // (a long way round: none — the end left as it is)
  }
  const a = seg(P[0]), b = seg(P[P.length - 1])
  if (a) out.push(...a)
  const s0 = out.length
  out.push(...P)
  const s1 = out.length - 1
  if (b) out.push(...b.reverse())
  const sAt = [0]; for (let i = 1; i < out.length; i++) sAt.push(sAt[i - 1] + Math.hypot(out[i][0] - out[i - 1][0], out[i][1] - out[i - 1][1]))
  for (let i = s0 - 1; i >= 0; i--) { const d = sAt[i + 1] - sAt[i]; out[i][2] = Math.max(out[i + 1][2] - 0.12 * d, Math.min(out[i + 1][2] + 0.12 * d, out[i][2])) }
  for (let i = s1 + 1; i < out.length; i++) { const d = sAt[i] - sAt[i - 1]; out[i][2] = Math.max(out[i - 1][2] - 0.12 * d, Math.min(out[i - 1][2] + 0.12 * d, out[i][2])) }
  out.forEach((q) => { q[2] = r1(q[2]) })
  return { ...w, pts: out, joined: [!!a, !!b] }
}

/**
 * THE TECHNICAL DISTRICTS' LANES (2026-12-17 — technical.ts; the user: "narrow paths … weave between them … rocky
 * texture roads in some and normal road in some … make sure all places can be reachable"): a NETWORK — each district's
 * hubs (its sculpt's — tech.json: a plain's middle, a pond's shore, a dry dip's floor, a bluff's overlook, a ridge's
 * saddle) and a few ends on the roads by its edge, joined by a spanning tree (Prim's, from the road ends: every hub
 * reached, each by its nearest), each link ghat's routing — its cost raised by the sculpt's lift (the corridors between
 * the landforms first, over a saddle or up a bluff's back where it must), up to 16 % — a link that winds over 2.2 × its
 * straight line tried again freer, then left out. Narrow (±2.2 m); rocky (no road paint) and dirt by turns; the dirt ones
 * walled by ROCK FORMATIONS (Rocks.ts — the user's frame: a dirt track by a pile of big stones).
 *   const g = await import('/src/oth/waysGen.ts'); await g.lanes(__oth.map, 0)
 */
export async function lanes(map: M, t: number, o: { base?: string } = {}) {
  const TECH = (await import('./technical')).TECH, [cx, cz, R] = TECH[t]
  const base = o.base ?? '/oth/valley', J = await (await fetch(`${base}/tech.json?v=${Date.now()}`)).json()
  const d = J.districts.find((q: { i: number }) => q.i === t)
  const L = new Int16Array(await (await fetch(`${base}/${d.file}?v=${Date.now()}`)).arrayBuffer())
  const lift = (x: number, z: number) => {
    const fx = (x - d.x0) / d.step, fz = (z - d.z0) / d.step, i = Math.floor(fx), j = Math.floor(fz)
    if (i < 0 || j < 0 || i >= d.n - 1 || j >= d.n - 1) return 0
    const u = fx - i, v = fz - j, q = j * d.n + i
    return Math.max(0, ((L[q] * (1 - u) + L[q + 1] * u) * (1 - v) + (L[q + d.n] * (1 - u) + L[q + d.n + 1] * u) * v) / 100)
  }
  // the road ends: a road's point by the ring, one a sixth of it
  const n = R > 800 ? 6 : 3, ring = R * 0.8
  const roads = [...(map.meta.outland?.trails?.lines ?? []), ...(map.meta.trails?.lines ?? [])]
  const nodes: { x: number; z: number; kind: string }[] = []
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2 + t * 0.7, x = cx + Math.cos(a) * ring, z = cz + Math.sin(a) * ring
    let best: number[] | null = null, bd = 320
    for (const Ln of roads) for (const q of Ln) {
      const dd = Math.hypot(q[0] - x, q[1] - z), dc = Math.hypot(q[0] - cx, q[1] - cz)
      if (dd < bd && dc < R - 40) { bd = dd; best = q }
    }
    if (best) nodes.push({ x: best[0], z: best[1], kind: 'road' })
  }
  for (const h of d.hubs as [number, number, string][]) nodes.push({ x: h[0], z: h[1], kind: h[2] })
  // Prim's from the road ends
  const inT = nodes.map((q) => q.kind === 'road'), edges: [number, number][] = []
  if (!inT.some(Boolean)) inT[0] = true
  for (;;) {
    let bi = -1, bj = -1, bd = 1e18
    for (let i = 0; i < nodes.length; i++) if (inT[i]) for (let j = 0; j < nodes.length; j++) if (!inT[j]) {
      const dd = (nodes[i].x - nodes[j].x) ** 2 + (nodes[i].z - nodes[j].z) ** 2
      if (dd < bd) { bd = dd; bi = i; bj = j }
    }
    if (bj < 0) break
    inT[bj] = true; edges.push([bi, bj])
  }
  const out: (ReturnType<typeof ghat1> & { walls?: boolean })[] = [], made: number[][] = []
  let q = 0
  for (const [i, j] of edges) {
    const A = nodes[i], B = nodes[j], straight = Math.hypot(B.x - A.x, B.z - A.z)
    if (straight < 25) continue
    const rocky = q % 2 === 0
    let w: ReturnType<typeof ghat1> = null, spare: ReturnType<typeof ghat1> = null
    // (the winding allowed: 2.2 × the straight line, or what its climb needs at ~13 % — an overlook 25 m up from 60 m away)
    const dh = Math.abs(map.height(B.x, B.z) - map.height(A.x, A.z)), most = Math.max(straight * 2.2 + 60, (dh / 0.13) * 1.5 + 120)
    for (const [gr, k, pad] of [[0.16, 0.12, 120], [0.22, 0.04, 140], [0.3, 0.02, 180]]) {
      w = ghat(map, A.x, A.z, B.x, B.z, { name: `lane-${t}-${q}`, rocky, rough: rocky ? 0.6 : 0, grade: gr, hw: 2.2, pinEnd: true, pad, avoid: made, cell: (x, z) => 1 + lift(x, z) * k })
      if (w && w.len <= most) break
      if (w && (!spare || w.len < spare.len)) spare = w
      w = null
    }
    // (every place reached: the shortest of the tries kept if it winds no more than 4 × — else left out, and said)
    if (!w && spare && spare.len <= straight * 4 + 300) w = spare
    if (!w) { console.warn('lane left out', t, A.kind, B.kind, Math.round(straight)); continue }
    refit(map, w.pts, 0.35)
    out.push({ ...w, ...(!rocky ? { walls: true } : {}) }); made.push(...w.pts)
    q++
  }
  return out
}

/** A LANE'S SURFACE ON THE GROUND (2026-12-17 — the user's picture of the first lanes: tall grey cuts and dark patches —
 *  "repetition and patches, remove those"): ghat's surface eased over ~30 m and held to 12–16 % cut 10–20 m faces into
 *  the sculpted land (92 m at worst); a lane's is the ground's own (coarseHeight — without the ways' cuts) eased over ±6 m,
 *  held to `grade` (35 %: a hard climb, an off-road track's), its ends on the ground — off it by over 2 m at 1.3 % of
 *  its points. In place. */
export function refit(map: M, P: number[][], grade: number): void {
  const s = [0]; for (let i = 1; i < P.length; i++) s.push(s[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]))
  const g = P.map((q) => map.coarseHeight(q[0], q[1]))
  const y = g.map((_, i) => { let t = 0, c = 0; for (let k = Math.max(0, i - 4); k < Math.min(P.length, i + 5); k++) if (Math.abs(s[k] - s[i]) <= 6) { t += g[k]; c++ } return t / c })
  const L = y.length - 1
  y[0] = g[0]; y[L] = g[L]
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 1; i <= L; i++) { const d = s[i] - s[i - 1]; y[i] = Math.max(y[i - 1] - grade * d, Math.min(y[i - 1] + grade * d, y[i])) }
    for (let i = L - 1; i >= 0; i--) { const d = s[i + 1] - s[i]; y[i] = Math.max(y[i + 1] - grade * d, Math.min(y[i + 1] + grade * d, y[i])) }
    y[0] = g[0]; y[L] = g[L]
  }
  P.forEach((q, i) => { q[2] = r1(y[i]) })
}
