// bounceroads.mjs — THE CARS' BOUNCE ALONG REAL ROADS (2026-12-15 — the user, on a phone: "repeated bounce … like the
// shock absorber is too much"): each car driven in the game by a bot with the throttle held — flat out on the straights
// and the easy bends, off it for the real ones — along a valley road (the long one nearest where a game starts) and
// outland roads, 30 s each, every physics step read:
//   ON ITS SPRINGS ± cm             the body's heave on its four wheels — their travel from rest, together — about its
//                                   mean (95 % of the time within this; the worst); its swings ≥ 3 cm a second; its
//                                   pitch on them (the front pair's travel less the rear's, halved). THE BOUNCE ITSELF:
//                                   what the dampers are there to stop — the land's own rise and fall is not in it.
//   the body over its ground ± cm   its height over the land under its middle, less its own mean over the second
//                                   round it (95 % of the time within this; the worst)
//   swings ≥ 4 cm a second          turns of that up and down
//   in the world / the ground       the body's own up and down against the road's own under it (the same way): how
//                                   much further the body swings than the road does
//   wheels off, all four off        % of wheel-steps in the air; hops a minute; off again within 1.5 s of landing
//   jolts                           the body's vertical acceleration, g RMS (the worst)
// What it found: at 55–65 km/h (speed.ts, 2026-12-14) the roads' own waves — ±3–16 cm over 12–32 m — come at the body's
// own 1.1–1.4 Hz; on dampers of ζ 0.3 / 0.5 every car bobbed ±5–13 cm about once a second along an outland road
// (±2–3 cm held to 35 km/h). Firmer since (spec.ts CLASS_DEFAULTS; `?dampers=old` the ones before — OLD=1 here drives
// both and sets them side by side).
//   node scripts/harness/bounceroads.mjs        (PORT=5200; CARS=gelande,sierra… — default every car of the garage;
//     ROADS=valley,outland,outland:2 — `:k` the k-th longest; SECS=30; CAP=35 a speed held to; OLD=1 the A/B)
import puppeteer from 'puppeteer-core'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const WIN = process.platform === 'win32'
const ALL = 'sierra,offroader,g500,e30,powerline,fortyfive,squarebody,bronc,scoutling,steppe,eightyeight,wrecker,guardian,gelande,forty,seventy,lynx,wayfarer,wagon63,grandwagon,boar,woodbox'
const CARS = (process.env.CARS || ALL).split(','), SECS = +(process.env.SECS || 30), CAP = +(process.env.CAP || 0)
const ROADS = (process.env.ROADS || 'valley,outland').split(','), OLD = !!process.env.OLD
const b = await puppeteer.launch({ executablePath: process.env.CHROME || (WIN ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'), headless: 'new', protocolTimeout: 900000, args: [WIN ? '--use-angle=d3d11' : '--use-angle=metal', '--mute-audio', '--disable-background-timer-throttling'], defaultViewport: { width: 960, height: 540 } })
const errs = []
const f = (v, d = 1) => v.toFixed(d)
const rows = []
for (const id of CARS) for (const old of OLD ? [true, false] : [false]) {
  const p = await b.newPage()
  p.on('pageerror', (e) => errs.push(`${id}: ${e.message.slice(0, 200)}`))
  await p.goto(`http://localhost:${process.env.PORT || 5200}/?tier=low&save=0&tour=0&tips=0&solorace=0&intro=0&report=0&companion=off&damage=0&hour=12&weather=clear&sound=0&car=${id}${old ? '&dampers=old' : ''}`, { waitUntil: 'load', timeout: 180000 })
  await p.waitForFunction(() => window.__oth?.ready && window.__oth.car?.sim, { timeout: 300000, polling: 500 })
  await sleep(2500)
  for (const road of ROADS) {
    const [where, kth] = road.split(':')
    const ok = await p.evaluate((where, CAP, KTH) => {
      const o = window.__oth, car = o.car, M = o.world.map.meta
      const lines = where === 'valley' ? M.trails.lines : (M.outland?.trails?.lines ?? [])
      if (!lines.length) return false
      const len = (L) => { let s = 0; for (let i = 1; i < L.length; i++) s += Math.hypot(L[i][0] - L[i - 1][0], L[i][1] - L[i - 1][1]); return s }
      // (the valley: the long road nearest where a game starts; the outland: its longest road — or the k-th longest)
      let L = null, best = 1e18
      if (KTH >= 0) L = lines.map((l) => [len(l), l]).sort((a, c) => c[0] - a[0])[KTH]?.[1] ?? null
      else for (const l of lines) {
        const n = len(l); if (n < 900) continue
        let d = 1e18; if (where === 'valley') { for (const q of l) d = Math.min(d, Math.hypot(q[0] + 245, q[1] + 341)) } else d = -n
        if (d < best) { best = d; L = l }
      }
      if (!L) return false
      // a point every 2 m along it
      const pts = [[L[0][0], L[0][1]]]; let left = 2
      for (let i = 1; i < L.length; i++) { const [ax, az] = L[i - 1], [bx, bz] = L[i], d = Math.hypot(bx - ax, bz - az); let s = left; for (; s <= d; s += 2) pts.push([ax + (bx - ax) * (s / d), az + (bz - az) * (s / d)]); left = s - d }
      let i0 = 20
      if (where === 'valley' && KTH < 0) { let bd = 1e18; for (let i = 0; i < pts.length; i++) { const d = Math.hypot(pts[i][0] + 245, pts[i][1] + 341); if (d < bd) { bd = d; i0 = i } } }
      else i0 = Math.floor(pts.length * 0.2)
      let path = pts.slice(i0)
      if (path.length < pts.length / 2) path = pts.slice(0, i0 + 1).reverse()
      const sim = car.sim
      if (!window.__step0) window.__step0 = sim.step.bind(sim)
      const step = window.__step0
      const h = Math.atan2(-(path[6][0] - path[0][0]), -(path[6][1] - path[0][1]))
      car.placeAt(path[0][0], path[0][1], h)
      o.drive?.(true)
      const B = (window.__bot = { path, i: 0, S: [] })
      sim.step = (dt) => {
        const t = sim.body.translation(), v = Math.abs(sim.speed)
        let bi = B.i, bd = 1e18
        for (let i = Math.max(0, B.i - 4); i < Math.min(path.length, B.i + 10); i++) { const d = (path[i][0] - t.x) ** 2 + (path[i][1] - t.z) ** 2; if (d < bd) { bd = d; bi = i } }
        B.i = bi
        const P_ = (k) => path[Math.min(path.length - 1, bi + k)]
        const turn = (k0, k1, k2) => { const a = P_(k0), m = P_(k1), e = P_(k2), h1 = Math.atan2(m[0] - a[0], m[1] - a[1]), h2 = Math.atan2(e[0] - m[0], e[1] - m[1]); return Math.abs(Math.atan2(Math.sin(h2 - h1), Math.cos(h2 - h1))) }
        const bend = turn(0, 9, 18), tight = Math.max(turn(0, 4, 8), turn(2, 6, 10))
        const look = Math.min(path.length - 1, bi + Math.round((tight > 0.9 ? 3.5 : 5 + 0.45 * v) / 2))
        const [tx, tz] = path[look]
        let err = Math.atan2(-(tx - t.x), -(tz - t.z)) - sim.heading
        err = Math.atan2(Math.sin(err), Math.cos(err))
        // (as a player with the throttle held: flat out on the straights and the easy bends, off it for the real ones)
        let target = (tight > 0.9 ? 10 : bend > 0.7 ? 18 : bend > 0.35 ? 32 : 200) / 3.6
        if (CAP) target = Math.min(target, CAP / 3.6)
        sim.controls.steer = Math.max(-1, Math.min(1, -err * 2.2))
        const over = v - target
        sim.controls.throttle = over < 0 ? 1 : over > 0.8 ? -Math.min(1, over * 0.6) : 0
        sim.controls.brake = over > 0.8
        sim.controls.handbrake = false
        const r = step(dt)
        const T = sim.body.translation(), lv = sim.body.linvel(), g = o.height(T.x, T.z)
        let air = 0; for (let k = 0; k < 4; k++) if (!sim.wheels[k]?.contact) air++
        // (the springs themselves: each wheel's travel from its rest — the four together the body's heave on its wheels,
        //  front less rear its pitch on them)
        const L = sim.wheels.map((w) => w?.lift ?? 0)
        B.S.push(T.y - g, lv.y, air, Math.abs(sim.speed) * 3.6, g, (L[0] + L[1] + L[2] + L[3]) / 4, (L[0] + L[1] - L[2] - L[3]) / 2)
        return r
      }
      return true
    }, where, CAP, kth === undefined ? -1 : +kth)
    if (!ok) { console.log(`${id} ${road}: no such road`); continue }
    await sleep(SECS * 1000)
    const R = await p.evaluate(() => {
      const o = window.__oth, S = window.__bot.S, K = 7, n = S.length / K
      o.car.sim.step = window.__step0
      // (after the first 4 s — the set-down and the pull away)
      const ys = [], vs = [], airs = [], sp = [], gs = [], hv = [], pc = []
      for (let i = 240; i < n; i++) { ys.push(S[i * K]); vs.push(S[i * K + 1]); airs.push(S[i * K + 2]); sp.push(S[i * K + 3]); gs.push(S[i * K + 4]); hv.push(S[i * K + 5]); pc.push(S[i * K + 6]) }
      const N = ys.length, W = 30
      // (a series less its own mean over the second round each step)
      const less = (a) => { let acc = 0; const pre = [0]; for (let i = 0; i < N; i++) { acc += a[i]; pre.push(acc) } return a.map((v, i) => { const s = Math.max(0, i - W), e = Math.min(N, i + W + 1); return v - (pre[e] - pre[s]) / (e - s) }) }
      const p95 = (a) => { const q = a.map(Math.abs).sort((x, y) => x - y); return [q[Math.floor(N * 0.95)] * 100, q[N - 1] * 100] }
      const dev = less(ys), [h95, hMax] = p95(dev), [w95] = p95(less(ys.map((y, i) => y + gs[i]))), [g95] = p95(less(gs))
      const turns = (a, by) => { let k = 0, ext = a[0], dir = 1; for (let i = 1; i < N; i++) { if (dir > 0 ? a[i] > ext : a[i] < ext) ext = a[i]; else if (Math.abs(a[i] - ext) >= by) { k++; dir = -dir; ext = a[i] } } return k }
      const sw = turns(dev, 0.04)
      // (on its springs: about their own mean over the whole drive — a spring has a rest, the land hasn't)
      const about = (a) => { const m = a.reduce((x, y) => x + y, 0) / N; return a.map((v) => v - m) }
      const hs = about(hv), ps = about(pc), [s95, sMax] = p95(hs), [pt95] = p95(ps), ssw = turns(hs, 0.03)
      let hops = 0, rep = 0, wair = 0, run = 0, last = -1e9
      for (let i = 0; i < N; i++) { wair += airs[i]; if (airs[i] === 4) { if (run === 0) { hops++; if (i - last < 90) rep++ } run++ } else { if (run > 0) last = i; run = 0 } }
      let sa = 0, peak = 0; for (let i = 1; i < N; i++) { const a = (vs[i] - vs[i - 1]) * 60; sa += a * a; peak = Math.max(peak, Math.abs(a)) }
      const T = N / 60, mean = sp.reduce((x, y) => x + y, 0) / N
      return { s95, sMax, pt95, ssw: ssw / T, secs: T, kmh: mean, top: Math.max(...sp), h95, hMax, sw: sw / T, w95, g95, off: 100 * wair / (4 * N), hops: hops * 60 / T, rep: rep * 60 / T, g: Math.sqrt(sa / N) / 9.81, gPeak: peak / 9.81 }
    })
    rows.push({ id, road, old, ...R })
    console.log(`${id.padEnd(11)} ${road.padEnd(10)}${OLD ? (old ? ' old ' : ' new ') : ' '}${f(R.kmh, 0).padStart(3)} km/h (top ${f(R.top, 0)})  ON ITS SPRINGS ±${f(R.s95).padStart(4)} cm (worst ${f(R.sMax, 0)}), ${f(R.ssw, 2)} swings/s, pitch ±${f(R.pt95)} cm  |  over its ground ±${f(R.h95).padStart(4)} cm (worst ${f(R.hMax, 0)})  swings ${f(R.sw, 2)}/s  in the world ±${f(R.w95)} / the ground ±${f(R.g95)}  a wheel off ${f(R.off, 0)} %  all four ${f(R.hops, 0)}/min, again ${f(R.rep, 0)}/min  jolts ${f(R.g, 2)} g (${f(R.gPeak, 1)})`)
  }
  await p.close()
}
await b.close()
let fail = 0
const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fail++ }
ok(errs.length === 0, `no page errors${errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''}`)
if (OLD) {
  // each car, its roads together: the firmer dampers against the ones before
  const mean = (a, k) => a.reduce((s, r) => s + r[k], 0) / Math.max(1, a.length)
  let worse = 0
  for (const id of CARS) {
    const a = rows.filter((r) => r.id === id && r.old), c = rows.filter((r) => r.id === id && !r.old)
    if (!a.length || !c.length) continue
    const was = mean(a, 's95'), now = mean(c, 's95')
    console.log(`   ${id.padEnd(11)} on its springs ±${f(was)} → ±${f(now)} cm (${f(100 * (now / was - 1), 0)} %), swings ${f(mean(a, 'ssw'), 2)} → ${f(mean(c, 'ssw'), 2)}/s, pitch ±${f(mean(a, 'pt95'))} → ±${f(mean(c, 'pt95'))} cm   over its ground ±${f(mean(a, 'h95'))} → ±${f(mean(c, 'h95'))} cm   jolts ${f(mean(a, 'g'), 2)} → ${f(mean(c, 'g'), 2)} g   all four off ${f(mean(a, 'hops'), 0)} → ${f(mean(c, 'hops'), 0)}/min`)
    if (now > was * 1.03) worse++
  }
  ok(worse === 0, `every car heaves less on its springs on the firmer dampers than on the ones before (${worse} don't)`)
}
console.log(fail ? 'SOME FAILED' : 'ALL PASS')
process.exit(fail ? 1 : 0)
