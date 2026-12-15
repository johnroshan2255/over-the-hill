// spotmap.mjs — A FREE PLACE TO SET A CAR DOWN, OVER THE WHOLE MAP (2026-12-15 — the user: "wherever they spawn in
// co-op make sure all spawn at a free space, not inside a tree or rock … with proper distance with other players —
// wherever in the whole map": src/oth/freeSpot.ts, main.ts byHost). One game, no server: a HOST stood at
//   · a point every STEP m along every road of the map, facing along it (where hosts mostly are),
//   · RAND points anywhere on the land, facing any way (woods, hillsides, shores, rock) — `land` where a car could
//     itself stand (≤ 0.42 over 3 m), `cliff` where it couldn't (a mountainside: told, not judged),
//   · by every place of the map (towers, ruins, garages, stations, the outland's places),
// and for each the place each of the FOUR bays would be given — NONE TOLD OF ANOTHER, nor of the host (four arriving
// at once see nobody) — then checked with the game's own queries, not the finder's:
//   nothing solid in the column over its box and ROOM m round it (the physics: rocks, crags, walls, trunks, props,
//   decks, roofs), no tree in its circle, dry under its
//   middle and corners, gentle (≤ 0.3 over 3 m) unless it says "steeper", inside the land's edge; no two of the four,
//   nor the host, nearer than GAP m box to box; how far from the host each came (median, 90 %, the farthest).
// PASS: nothing in a solid / a tree / water, no two nearer than GAP, a place found for ≥ 99 % of the asks of a host
// who stands where a car can, a host on a road: every bay placed, 90 % within 32 m.
// THEN THE CAR IS SET DOWN ON DROP OF THEM FOR REAL (half of them the places with a rock's middle within a metre of
// the car's circle — `rocks`, the rocks' own list —, the rest every n-th): 1.5 s later it stands still, on its wheels
// as the ground lies (within 12° of it), on the ground — not held up on a rock, not thrown, not sunk —, and the
// engine's own world, stepped by then with everything there, finds nothing solid in its column either.
//   env: PORT (5200), STEP (250), RAND (1500), GAP (2), ROOM (0.4), DROP (160), Q (more of the query)
import puppeteer from 'puppeteer-core'
const PORT = process.env.PORT || 5200, STEP = Number(process.env.STEP || 250), RAND = Number(process.env.RAND || 1500), GAP = Number(process.env.GAP || 2), ROOM = Number(process.env.ROOM || 0.4), DROP = Number(process.env.DROP || 160)
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
let fail = 0
const check = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fail++ }
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 1800000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--mute-audio', '--window-size=640,360'], defaultViewport: { width: 640, height: 360 } })
const p = await b.newPage()
p.on('pageerror', (e) => { if (!/AudioContext/.test(e.message)) { console.log('[pageerror]', e.message); fail++ } })
await p.goto(`http://localhost:${PORT}/?tier=low&save=0&tour=0&tips=0&solorace=0&intro=0&report=0${process.env.Q ? `&${process.env.Q}` : ''}`, { waitUntil: 'load', timeout: 180000 })
await p.waitForFunction(() => window.__oth?.ready && window.__oth.car?.sim, { timeout: 300000, polling: 500 })
// (the outland's woods are placed after play starts: every tree in before the first ask)
await p.waitForFunction(() => window.__oth.outlandPlaced !== false, { timeout: 300000, polling: 1000 }).catch(() => console.log('   (outlandPlaced never said — going on)'))
await new Promise((r) => setTimeout(r, 3000))

const R = await p.evaluate(({ STEP, RAND, GAP, ROOM, DROP }) => {
  const o = window.__oth, map = o.world.map, M = map.meta, half = o.car.half, hx = half.x, hz = half.z, Rc = Math.hypot(hx, hz)
  const wet = (x, z) => map.waterAt(x, z) !== null || map.drowned(x, z)
  // ---- the hosts
  const hosts = []
  const along = (L, kind) => {
    let run = 0, next = STEP / 2
    for (let k = 0; k + 1 < L.length; k++) {
      const dx = L[k + 1][0] - L[k][0], dz = L[k + 1][1] - L[k][1], len = Math.hypot(dx, dz)
      for (; next <= run + len; next += STEP) { const t = (next - run) / len; hosts.push({ kind, x: L[k][0] + dx * t, z: L[k][1] + dz * t, h: Math.atan2(-dx, -dz) }) }
      run += len
    }
  }
  let roadKm = 0
  for (const L of M.trails.lines) { along(L, 'track'); for (let k = 0; k + 1 < L.length; k++) roadKm += Math.hypot(L[k + 1][0] - L[k][0], L[k + 1][1] - L[k][1]) / 1000 }
  for (const L of M.outland?.trails?.lines ?? []) { along(L, 'road'); for (let k = 0; k + 1 < L.length; k++) roadKm += Math.hypot(L[k + 1][0] - L[k][0], L[k + 1][1] - L[k][1]) / 1000 }
  let seed = 12345
  const rnd = () => { let t = (seed += 0x6d2b79f5); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
  const lim = map.play - 80
  for (let n = 0, tries = 0; n < RAND && tries < RAND * 20; tries++) { const x = (rnd() * 2 - 1) * lim, z = (rnd() * 2 - 1) * lim; if (wet(x, z)) continue; const y = map.height(x, z); let sl = 0; for (let a = 0; a < 8; a++) sl = Math.max(sl, Math.abs(map.height(x + Math.cos(a * Math.PI / 4) * 3, z + Math.sin(a * Math.PI / 4) * 3) - y) / 3); hosts.push({ kind: sl <= 0.42 ? 'land' : 'cliff', x, z, h: rnd() * Math.PI * 2 }); n++ }
  for (const l of [...(M.landmarks ?? []), ...(M.outland?.places ?? [])]) for (const a of [0, 2.1, 4.2]) { const x = l.x + Math.cos(a) * 14, z = l.z + Math.sin(a) * 14; if (Math.abs(x) < lim && Math.abs(z) < lim && !wet(x, z)) hosts.push({ kind: 'place', x, z, h: a, name: l.name ?? l.kind ?? l.id }) }
  // ---- the asks
  const t0 = performance.now()
  const SP = o.standing()
  const made = performance.now() - t0
  const stat = {}, bad = [], far = [], nulls = [], byRock = [], plain = []
  let asks = 0, ms = 0, worstMs = 0, least = Infinity, leastAt = null
  for (const H of hosts) {
    const S = (stat[H.kind] ??= { hosts: 0, found: 0, none: 0, steep: 0, road: 0, d: [] })
    S.hosts++
    const hostFoot = { x: H.x, z: H.z, r: Rc, h: H.h, hx, hz }
    const got = []
    for (let set = 0; set < 4; set++) {
      const t1 = performance.now()
      const s = o.freeSpot(H.x, H.z, H.h, set, [])
      const dt = performance.now() - t1
      ms += dt; worstMs = Math.max(worstMs, dt); asks++
      if (!s) { S.none++; nulls.push({ kind: H.kind, x: Math.round(H.x), z: Math.round(H.z), set, name: H.name }); continue }
      S.found++; if (s.steep) S.steep++; if (s.road) S.road++
      S.d.push(s.d)
      if (s.d > 90) far.push({ kind: H.kind, x: Math.round(H.x), z: Math.round(H.z), set, d: Math.round(s.d), name: H.name })
      // the checks — the game's own queries
      const why = []
      const cs = Math.cos(s.heading), sn = Math.sin(s.heading)
      // (under the box itself, a point every 0.4 m — not the finder's own points)
      let w = false
      for (let a = -3; a <= 3 && !w; a++) for (let c = -6; c <= 6 && !w; c++) w = wet(s.x + (a / 3) * hx * cs - (c / 6) * hz * sn, s.z - (a / 3) * hx * sn - (c / 6) * hz * cs)
      if (w) why.push('wet')
      if (o.world.trees.nearestIndex(s.x, s.z, Rc, 0) >= 0) why.push('tree')
      // (the column over its box and ROOM m round it: no rock, wall, prop, trunk, deck)
      if (!o.columnFree(s.x, s.z, s.heading, hx + ROOM, hz + ROOM)) why.push('solid')
      // (a rock's middle within a metre of its circle: one of the first to be DRIVEN ONTO below)
      const nr = o.standing_near(s.x, s.z, Rc + 1)
      let rocky = false
      for (let k = 0; k < nr.rocks.length; k += 2) if (Math.hypot(nr.rocks[k] - s.x, nr.rocks[k + 1] - s.z) < Rc + 1) rocky = true
      ;(rocky ? byRock : plain).push({ kind: H.kind, x: s.x, z: s.z, h: s.heading, steep: s.steep })
      if (Math.abs(s.x) > map.play - 60 || Math.abs(s.z) > map.play - 60) why.push('edge')
      const h0 = map.height(s.x, s.z)
      let sl = 0
      for (let a = 0; a < 8; a++) sl = Math.max(sl, Math.abs(map.height(s.x + Math.cos(a * Math.PI / 4) * 3, s.z + Math.sin(a * Math.PI / 4) * 3) - h0) / 3)
      if (sl > 0.3001 && !s.steep) why.push('slope ' + sl.toFixed(2))
      if (sl > 0.4201) why.push('too steep ' + sl.toFixed(2))
      if (why.length) bad.push({ kind: H.kind, x: +s.x.toFixed(1), z: +s.z.toFixed(1), set, why: why.join(','), name: H.name })
      got.push({ x: s.x, z: s.z, r: Rc, h: s.heading, hx, hz })
    }
    const all = [hostFoot, ...got]
    for (let a = 0; a < all.length; a++) for (let c = a + 1; c < all.length; c++) { const g = o.footGap(all[a], all[c]); if (g < least) { least = g; leastAt = { kind: H.kind, x: Math.round(H.x), z: Math.round(H.z), a, c, g: +g.toFixed(2) } } if (g < GAP) bad.push({ kind: H.kind, x: Math.round(H.x), z: Math.round(H.z), why: `gap ${g.toFixed(2)} between ${a ? 'bay ' + (a - 1) : 'the host'} and bay ${c - 1}` }) }
  }
  const q = (D, f) => { const s = [...D].sort((x, y) => x - y); return s.length ? +s[Math.floor((s.length - 1) * f)].toFixed(1) : null }
  for (const k of Object.keys(stat)) { const S = stat[k]; S.median = q(S.d, 0.5); S.p90 = q(S.d, 0.9); S.p99 = q(S.d, 0.99); S.max = q(S.d, 1); delete S.d }
  // (the places to set the car down on for real: those by a rock first, then every n-th of the rest)
  const drops = [...byRock.filter((_, k) => k % Math.max(1, Math.ceil(byRock.length / (DROP / 2))) === 0), ...plain.filter((_, k) => k % Math.max(1, Math.ceil(plain.length / (DROP / 2))) === 0)]
  return { drops, nrock: byRock.length, hosts: hosts.length, roadKm: +roadKm.toFixed(1), roadPlaces: SP.road.length, made: +made.toFixed(1), asks, ms: +(ms / asks).toFixed(2), worstMs: +worstMs.toFixed(1), stat, bad: bad.slice(0, 30), nbad: bad.length, far: far.slice(0, 12), nfar: far.length, nulls: nulls.slice(0, 20), nnull: nulls.length, least: +least.toFixed(2), leastAt }
}, { STEP, RAND, GAP, ROOM, DROP })

console.log(`the map: ${R.roadKm} km of roads, ${R.roadPlaces} places along them (made in ${R.made} ms); ${R.hosts} hosts, ${R.asks} asks — ${R.ms} ms an ask (the worst ${R.worstMs} ms)`)
for (const [k, S] of Object.entries(R.stat)) console.log(`   ${k.padEnd(6)} ${String(S.hosts).padStart(5)} hosts: found ${S.found} (on a road ${S.road}, steeper ${S.steep}), none ${S.none} — m from the host: median ${S.median}, 90 % ${S.p90}, 99 % ${S.p99}, the farthest ${S.max}`)
for (const x of R.bad) console.log('   BAD', JSON.stringify(x))
for (const x of R.nulls) console.log('   none', JSON.stringify(x))
for (const x of R.far) console.log('   far', JSON.stringify(x))
check(R.nbad === 0, `nothing set down in or within ${ROOM} m of a solid, under one, in a tree or water, on a slope, or within ${GAP} m of another (${R.nbad} wrong)`)
check(R.least >= GAP, `the least gap box to box, anywhere: ${R.least} m (${JSON.stringify(R.leastAt)})`)
{ const J = Object.entries(R.stat).filter(([k]) => k !== 'cliff').map(([, S]) => S), f = J.reduce((n, S) => n + S.found, 0), z = J.reduce((n, S) => n + S.none, 0)
  check(z <= (f + z) * 0.01, `a host where a car can stand: a place found for ${f} of ${f + z} asks (${z} none)`) }
console.log(`   (${R.nfar} of them more than 90 m from the host — the longer search)`)
const rd = ['track', 'road'].map((k) => R.stat[k]).filter(Boolean)
check(rd.every((S) => S.none === 0 && S.p90 <= 32 && S.max <= 90), `a host on a road: a place for every bay, 90 % within 32 m (${rd.map((S) => S.p90).join(' / ')} m), none past 90 (${rd.map((S) => S.max).join(' / ')} m)`)
// ---- set down for real
{
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  let wrong = 0, worstTilt = 0, worstMove = 0
  for (const d of R.drops) {
    await p.evaluate((d) => window.__oth.car.placeAt(d.x, d.z, d.h), d)
    await sleep(1500)
    const a = await p.evaluate(() => { const o = window.__oth, P = o.car.pos; return { x: P.x, y: P.y, z: P.z } })
    await sleep(500)
    const r = await p.evaluate((d) => {
      const o = window.__oth, map = o.world.map, P = o.car.pos, q = o.car.root.quaternion
      // (the car's up, and the ground's — over 1.5 m each way)
      const up = [2 * (q.x * q.y - q.w * q.z), 1 - 2 * (q.x * q.x + q.z * q.z), 2 * (q.y * q.z + q.w * q.x)]
      const gx = (map.height(P.x + 1.5, P.z) - map.height(P.x - 1.5, P.z)) / 3, gz = (map.height(P.x, P.z + 1.5) - map.height(P.x, P.z - 1.5)) / 3, gl = Math.hypot(gx, 1, gz)
      const dot = (-gx * up[0] + up[1] - gz * up[2]) / gl
      const hf = o.car.half
      return { world: o.columnWorld(d.x, d.z, d.h, hf.x + 0.3, hf.z + 0.3), x: P.x, y: P.y, z: P.z, tilt: Math.acos(Math.max(-1, Math.min(1, dot))) * 180 / Math.PI, over: P.y - map.height(P.x, P.z), off: Math.hypot(P.x - d.x, P.z - d.z), kmh: o.car.speedKmh }
    }, d)
    const moved = Math.hypot(r.x - a.x, r.z - a.z, r.y - a.y)
    worstTilt = Math.max(worstTilt, r.tilt); worstMove = Math.max(worstMove, r.off)
    const why = []
    if (r.tilt > 12) why.push(`tilted ${r.tilt.toFixed(0)}°`)
    if (r.off > (d.steep ? 3 : 1)) why.push(`${r.off.toFixed(1)} m from where it was put`)
    if (moved > (d.steep ? 0.5 : 0.15)) why.push(`still moving (${moved.toFixed(2)} m in 0.5 s)`)
    if (r.over < -0.3 || r.over > 1.3) why.push(`${r.over.toFixed(2)} m over the ground`)
    // (the engine's own world, now that it has stepped with what stands there: the column over where it was put)
    if (!r.world) why.push('something solid in its column (the world, after its steps)')
    if (why.length) { wrong++; console.log('   DROP', JSON.stringify({ kind: d.kind, x: +d.x.toFixed(1), z: +d.z.toFixed(1), steep: d.steep }), why.join(', ')) }
  }
  check(wrong === 0, `the car set down for real on ${R.drops.length} of the places (${R.nrock} have a rock by them): stands still, level with its ground, on it (${wrong} wrong; the most tilt ${worstTilt.toFixed(1)}°, the farthest from its place ${worstMove.toFixed(2)} m)`)
}
await b.close()
console.log(fail ? 'SOME FAILED' : 'ALL PASS')
process.exit(fail ? 1 : 0)
