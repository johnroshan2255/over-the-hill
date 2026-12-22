// eventplay.mjs [outDir] — THE EVENTS PLAYED AS PEOPLE PLAY THEM (2026-12-16 — the user: "play all the events like a
// human with all possible combinations in solo and in co-op and fix any logical issues"). coopall.mjs SETS cars down on
// the checkpoints; here every car is DRIVEN — the real physics, along the GPS's own road route (`__oth.routeOf`), at a
// driver's speed, slowing for bends, backing off when stuck as a player would (and, only if that fails, put back on
// the road further on: a RESET, logged with where) — and the keys a player presses: F out, F at the ladder, Y / N.
// The combinations nobody had played: a PASSENGER in another's car through each event, the PLANE flown over a race /
// a climb / a hide / a convoy, an accept while flying, on foot or sat in another's car (the drop race), and SOLO's time
// race: driven there, a teleport mid-race, flown there, the car wrecked, declined, left unanswered.
//   node scripts/harness/eventplay.mjs <outdir>   env: PORT (5200), SERVER (the release binary), PARTS
//   (race,climb,king,hide,convoy,drop,solo), SPORT (5280)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'

const outDir = process.argv[2] ?? "eventplay"
fs.mkdirSync(outDir, { recursive: true })
const PORT = process.env.PORT || 5200, BASE = `http://localhost:${PORT}`
const SERVER = process.env.SERVER || '../backend/target/release/overhill-server'
const SPORT = process.env.SPORT || 5280
const PARTS = (process.env.PARTS || 'race,climb,king,hide,convoy,drop,solo').split(',')
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : 'metal'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
// (a crash closes its browsers and its server too: thrown out of, the four ran on unseen — seven of them filled the machine's
//  memory, 2026-12-22)
for (const ev of ['uncaughtException', 'unhandledRejection', 'SIGTERM']) process.on(ev, async (e) => { console.log(`FAIL  the harness itself: ${e?.stack ?? e}`); await Promise.race([Promise.all(browsers.map((b) => b.close().catch(() => {}))), new Promise((r) => setTimeout(r, 5000))]); try { server.kill('SIGINT') } catch { /* not begun */ } process.exit(1) })
const check = (c, what) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${what}`); if (!c) ok = false; return c }
const note = (what) => console.log(`  · ${what}`)
const EV = JSON.parse(fs.readFileSync(new URL('../../../proto/events.json', import.meta.url), 'utf8'))
const K = EV.kinds

// ---- the server (a scratch database)
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'oth-play-'))
const ADMIN = 'the-harness-admin-token'
const server = spawn(SERVER, [], { env: { ...process.env, OVERHILL_ADDR: `127.0.0.1:${SPORT}`, OVERHILL_DB: path.join(tmp, 'game.db'), OVERHILL_MAPS: path.resolve('public/oth'), OVERHILL_DRAIN_SECS: '0', OVERHILL_ADMIN: ADMIN, RUST_LOG: 'warn' }, stdio: ['ignore', 'inherit', 'inherit'] })
for (let i = 0; i < 100; i++) { try { if ((await fetch(`http://127.0.0.1:${SPORT}/health`)).ok) break } catch { /* not up */ } await sleep(100) }
process.on('exit', () => { try { server.kill('SIGKILL') } catch { /* gone */ } })
const api = async (method, p, body, token) => {
  const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined })
  const j = await r.json().catch(() => null)
  if (!r.ok) throw new Error(`${method} ${p}: ${r.status} ${JSON.stringify(j)}`)
  return j
}

// ---- the browsers
const errs = [], browsers = []
const launch = async () => {
  const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 900000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--window-size=960,540', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], defaultViewport: { width: 960, height: 540 } })
  browsers.push(b)
  return b
}
const watch = (p, who) => {
  p.on('pageerror', (e) => { if (/AudioContext/.test(e.message)) return; errs.push(`${who}: ${e.message}`); console.log(`[${who} pageerror]`, e.message) })
  p.on('console', (m) => { if (m.type() === 'error') { const t = m.text(); if (!/favicon|ERR_|404|502|500|503|WebSocket|AudioContext/.test(t)) { errs.push(`${who}: ${t.slice(0, 200)}`); console.log(`[${who}]`, t.slice(0, 240)) } } })
}
const toastHook = () => {
  window.__toasts = []
  let last = ''
  new MutationObserver(() => { const t = document.querySelector('.oth-toast'); const s = t?.classList.contains('on') ? t.textContent : ''; if (s && s !== last) window.__toasts.push(s); last = s ?? '' }).observe(document, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class'] })
}
const direct = async (b, acct, id, who) => {
  const p = await b.newPage()
  watch(p, who)
  await p.evaluateOnNewDocument((a) => { localStorage.setItem('overhill.player.v1', JSON.stringify(a)) }, acct)
  await p.evaluateOnNewDocument(toastHook)
  await p.goto(`${BASE}/?coop=${id}&tier=low&tour=0&save=0`, { waitUntil: 'load' })
  return p
}
const inGame = (p, ms = 180000) => p.waitForFunction(() => window.__oth?.ready && window.__oth.coop && !window.__oth.coop.session.closed, { timeout: ms, polling: 500 })

// ---- the game, as the harness reads it
const ev = (p) => p.evaluate(() => { const s = window.__oth.events?.state; return s ? { id: s.id, kind: s.kind, phase: s.phase, course: s.course, entrants: s.entrants, hider: s.hider, target: s.target } : null })
const card = (p) => p.evaluate(() => { const c = document.querySelector('.oth-event:not(.oth-solo)'); return c?.classList.contains('on') ? { title: c.querySelector('b').textContent, line: c.querySelector('span').textContent } : null })
const phaseAll = (P, want, ms = 30000) => Promise.all(P.map((p) => p.waitForFunction((w) => window.__oth.events?.state?.phase === w, { timeout: ms, polling: 100 }, want).then(() => true, () => false))).then((a) => a.every(Boolean))
// (the call over and the event begun — a far start's call is longer by the drive, events.rs call_more —, or gone; SAID when it
//  never ran: a part skipped in silence read as passed, 2026-12-22)
const runs = async (P, kind) => {
  const r = await Promise.all(P.map((p) => p.waitForFunction(() => { const e = window.__oth.events?.state; return !e ? 'gone' : e.phase === 'run' ? 'run' : false }, { timeout: 330000, polling: 100 }).then((h) => h.jsonValue(), () => 'no answer')))
  const ok = r.every((x) => x === 'run')
  check(ok, `the ${kind} ran (${r.join(', ')})`)
  if (!ok) note(`why: ${JSON.stringify(await P[0].evaluate(() => ({ said: (window.__toasts ?? []).slice(-6), state: window.__oth.events?.state ?? null, result: window.__oth.events?.lastResult ?? null, at: window.__oth.car.pos })))}`)
  return ok
}
const noEvent = (p, ms = 40000) => p.waitForFunction(() => !window.__oth.events?.state, { timeout: ms, polling: 200 }).then(() => true, () => false)
const call = (p, kind) => p.evaluate((k) => window.__oth.coop.session.callEvent(k).then(() => 'called', (e) => e.message), kind)
const sidOf = (p) => p.evaluate(() => window.__oth.coop.session.me.sid)
const carOf = (p) => p.evaluate(() => { const c = window.__oth.car; return { x: c.pos.x, z: c.pos.z, h: c.sim.heading, kmh: Math.abs(c.speedKmh ?? 0) } })
const stand = (p) => p.evaluate(() => { const o = window.__oth; return { foot: o.onFoot, pas: o.passenger?.phase ?? null, flying: !!o.plane?.sim && o.plane?.flying, held: o.car.held } })
const waitFor = async (p, fn, arg, ms = 20000) => { try { await p.waitForFunction(fn, { timeout: ms, polling: 200 }, arg); return true } catch { return false } }
const heroTo = (p, x, z, h = 0) => p.evaluate((s) => { const o = window.__oth; o.hero.appear(s.x, s.z, s.h); o.footCam() }, { x, z, h })
const scoreOf = (p, sid) => p.evaluate((s) => window.__oth.events.stand?.find((r) => r.sid === s) ?? null, sid)
const mendAll = (P) => Promise.all(P.map((p) => p.evaluate(() => { const o = window.__oth; o.car.damage?.repair?.(); if (o.car.fuel !== undefined) o.car.fuel = 1 })))

/** p out of whatever it's in, on foot */
const out = async (p) => {
  // (up a tower — the race before ended there: down its ladder first, as a player would; in a part after it he was "on foot"
  //  at the top, never in his car again)
  if (await p.evaluate(() => !!window.__oth.climb)) {
    await waitFor(p, () => !window.__oth.climb || window.__oth.climb.atTop, null, 25000)
    await p.evaluate(() => { if (window.__oth.climb) window.__oth.foot() })
    await waitFor(p, () => !window.__oth.climb && !window.__oth.cut, null, 40000)
  }
  for (let k = 0; k < 6; k++) {
    const s = await p.evaluate(() => ({ foot: window.__oth.onFoot, pas: !!window.__oth.passenger, cut: !!window.__oth.cut }))
    if (s.foot && !s.pas && !s.cut) return true
    if (!s.cut) {
      await p.waitForFunction(() => Math.abs(window.__oth.car.speedKmh ?? 0) < 3, { timeout: 8000, polling: 100 }).catch(() => {})
      await p.evaluate(() => window.__oth.foot())
    }
    await sleep(1500)
  }
  return waitFor(p, () => window.__oth.onFoot && !window.__oth.passenger && !window.__oth.cut && window.__oth.hero.state === 'move')
}
/** p (on foot) into the car whose owner is `os` (as p draws it), by its right side: a passenger */
const sitIn = async (p, os) => {
  await out(p)
  const c = await p.evaluate((s) => { const q = window.__oth.coop.remotes.carPose(s); return q ? { x: q.p[0], z: q.p[2], q: q.q } : null }, os)
  if (!c) return false
  const [x, y, z, w] = c.q, rx = 1 - 2 * (y * y + z * z), rz = 2 * (x * z - w * y)
  await heroTo(p, c.x + rx * 3, c.z + rz * 3, Math.atan2(-rx, -rz))
  await sleep(1500)
  await p.evaluate(() => window.__oth.foot())
  return waitFor(p, () => window.__oth.passenger?.phase === 'seated', null, 20000)
}
/** p (a passenger, or on foot by it) back into its own car */
const intoOwn = async (p) => {
  await out(p)
  const c = await carOf(p)
  await heroTo(p, c.x - Math.cos(c.h) * 3, c.z + Math.sin(c.h) * 3)
  await sleep(1200)
  await p.evaluate(() => window.__oth.foot())
  return waitFor(p, () => !window.__oth.onFoot && !window.__oth.cut, null, 20000)
}

// ---- THE DRIVER: the car's own controls (Vehicle.pilot — what the keys set), along a polyline every 2 m
const DRIVER = () => {
  const o = window.__oth
  window.__drv = {
    log: [],
    /** drive along pts ([x, z, …]) at `speed` m/s; done within `within` m of its end, stopped there (brake) */
    go(flat, speed = 16, within = 6, capS = 600) {
      const pts = []
      for (let i = 0; i < flat.length; i += 2) pts.push([flat[i], flat[i + 1]])
      const car = o.car
      let idx = 0, offSq = 0, bestIdx = 0, bestT = performance.now(), back = 0, backSteer = 0, tries = 0, resets = 0, stopping = false
      const stuck = []
      const T0 = performance.now()
      return new Promise((res) => {
        car.pilot = (dt, sim) => {
          const t = sim.body.translation()
          let bi = idx, bd = 1e18
          for (let i = Math.max(0, idx - 5); i < Math.min(pts.length, idx + 60); i++) { const d = (pts[i][0] - t.x) ** 2 + (pts[i][1] - t.z) ** 2; if (d < bd) { bd = d; bi = i } }
          idx = bi; offSq = bd
          const c = sim.controls
          c.boost = false; c.footBrake = 0; c.lift = 0; c.parked = false; c.handbrake = false
          const v = Math.abs(sim.speed), end = pts[pts.length - 1]
          if (stopping || Math.hypot(end[0] - t.x, end[1] - t.z) <= within) { stopping = true; c.throttle = 0; c.brake = true; c.footBrake = 1; c.steer = 0; return true }   // (footBrake IS the pedal; `brake` alone only coasts: 52 m from 40 km/h, out of the ring again — 2026-12-22)
          if (back > 0) { back -= dt; c.throttle = -1; c.brake = false; c.steer = backSteer; return true }
          const P = pts[Math.min(pts.length - 1, idx + Math.round((5 + 0.55 * v) / 2))]
          let err = Math.atan2(-(P[0] - t.x), -(P[1] - t.z)) - sim.heading
          err = Math.atan2(Math.sin(err), Math.cos(err))
          let bend = 0
          for (let k = 0; k < 3; k++) {
            const a = pts[Math.min(pts.length - 1, idx + k * 8)], b = pts[Math.min(pts.length - 1, idx + k * 8 + 8)], d = pts[Math.min(pts.length - 1, idx + k * 8 + 16)]
            const h1 = Math.atan2(b[0] - a[0], b[1] - a[1]), h2 = Math.atan2(d[0] - b[0], d[1] - b[1])
            bend = Math.max(bend, Math.abs(Math.atan2(Math.sin(h2 - h1), Math.cos(h2 - h1))))
          }
          const left = Math.hypot(end[0] - t.x, end[1] - t.z)
          const target = Math.max(5, Math.min(speed - bend * 30, 4 + left * 0.5))
          c.steer = Math.max(-1, Math.min(1, -err * 2.2))
          const over = v - target
          c.throttle = over < 0 ? Math.min(1, -over * 0.4 + 0.35) : 0
          c.brake = over > 1.5; c.footBrake = over > 1.5 ? Math.min(1, over * 0.3) : 0
          return true
        }
        const f = (now) => {
          if (!car.pilot) return res({ ok: false, why: 'taken off it' })
          if (idx > bestIdx + 1) { bestIdx = idx; bestT = now; tries = 0 }
          const t = car.pos, end = pts[pts.length - 1]
          if (stopping && Math.abs(car.sim.speed) < 0.8) { car.pilot = null; return res({ ok: true, secs: (now - T0) / 1000, resets, stuck }) }
          // stuck: back off as a player would (twice), then put back on the road further on
          if (!stopping && now - bestT > 3500 && back <= 0) {
            if (tries < 2) { tries++; back = 1.6; backSteer = (tries % 2 ? 1 : -1); bestT = now }
            else {
              { const sim = car.sim, g = o.world.map, hx = -Math.sin(sim.heading), hz = -Math.cos(sim.heading), slope = (g.height(t.x + hx * 4, t.z + hz * 4) - g.height(t.x - hx * 4, t.z - hz * 4)) / 8
                stuck.push([Math.round(t.x), Math.round(t.z)]); window.__drv.log.push({ at: [Math.round(t.x), Math.round(t.z)], slope: +slope.toFixed(2), kmh: +(car.speedKmh ?? 0).toFixed(1), gear: sim.gear, ctl: { ...sim.controls }, water: g.waterAt?.(t.x, t.z) ?? null, off: Math.round(Math.sqrt(offSq)) })
                window.__drv.onStuck?.() }
              const j = Math.min(pts.length - 2, bestIdx + 12), q = pts[Math.min(pts.length - 1, j + 3)]
              car.placeAt(pts[j][0], pts[j][1], Math.atan2(-(q[0] - pts[j][0]), -(q[1] - pts[j][1])))
              idx = bestIdx = j; bestT = now; tries = 0; resets++
            }
          }
          if ((now - T0) / 1000 > capS) { car.pilot = null; return res({ ok: false, why: 'out of time', at: [Math.round(t.x), Math.round(t.z)], left: Math.round(Math.hypot(end[0] - t.x, end[1] - t.z)), resets, stuck }) }
          requestAnimationFrame(f)
        }
        requestAnimationFrame(f)
      })
    },
    stop() { o.car.pilot = null },
  }
}
const resample = (flat, step = 2) => {
  const o = [flat[0], flat[1]]
  for (let i = 2; i < flat.length; i += 2) {
    const ax = o[o.length - 2], az = o[o.length - 1], bx = flat[i], bz = flat[i + 1], L = Math.hypot(bx - ax, bz - az)
    if (L < 1e-3) continue
    const n = Math.max(1, Math.round(L / step))
    for (let k = 1; k <= n; k++) o.push(ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n)
  }
  return o
}
/** the road route from where p's car is through `via` ([[x, z], …]) — each leg the GPS's, the last metres straight */
const routeVia = async (p, via) => {
  const flat = await p.evaluate((via) => {
    const o = window.__oth, c = o.car.pos, r = [c.x, c.z]
    let sx = c.x, sz = c.z
    for (const [x, z] of via) { const leg = o.routeOf(sx, sz, x, z); for (let i = 0; i < leg.length; i += 2) r.push(leg[i], leg[i + 1]); r.push(x, z); sx = x; sz = z }
    return r
  }, via)
  return resample(flat)
}
/** p's car driven through `via` (the road between) at `speed`; stopped within `within` of the last */
const driveVia = async (p, via, speed = 16, within = 6, capS = 600) => {
  const pts = await routeVia(p, via)
  return p.evaluate((pts, s, w, c) => window.__drv.go(pts, s, w, c), pts, speed, within, capS)
}
/** straight at a point (off-road: a climb) */
const driveStraight = async (p, x, z, speed = 8, within = 6, capS = 300) => {
  const c = await carOf(p)
  return p.evaluate((pts, s, w, cap) => window.__drv.go(pts, s, w, cap), resample([c.x, c.z, x, z]), speed, within, capS)
}
const said = (r) => r ? `${r.ok ? 'there' : `NOT there (${r.why}${r.left ? `, ${r.left} m short` : ''})`}${r.secs ? ` in ${Math.round(r.secs)} s` : ''}${r.resets ? ` · ${r.resets} reset(s) at ${JSON.stringify(r.stuck)}` : ''}` : '—'

/** p takes off in its own plane and is carried (the harness's hand) `agl` m over the ground to (x, z), held circling */
const PLANE = () => {
  window.__fly = {
    async up() {
      const o = window.__oth
      o.boardPlane(true)
      for (let i = 0; i < 40 && !o.plane?.sim; i++) await new Promise((r) => setTimeout(r, 250))
      const pl = o.plane
      pl.sim.ctl.flaps = 2
      pl.pilot = (s) => { const c = s.ctl, kt = s.airspeed / 0.5144; c.throttle = 1; c.pitch = s.grounded ? (kt > 52 ? 0.35 : 0) : Math.max(-0.5, Math.min(0.6, (0.1 - Math.asin(s.v.y / Math.max(1, s.speed))) * 3)); c.roll = -s.bank * 2; if (!s.grounded) s.ctl.flaps = 0 }
      for (let i = 0; i < 400; i++) { await new Promise((r) => setTimeout(r, 250)); const s = pl.sim; if (s.p.y - o.world.map.height(s.p.x, s.p.z) > 40) return true }   // (100 s: a slow machine's take-off)
      return false
    },
    /** carried there: the plane's place set each frame along the line at `agl` m over the ground, then circled */
    to(x, z, agl = 30, ms = 6000) {
      const o = window.__oth, s = o.plane.sim
      const x0 = s.p.x, z0 = s.p.z, T0 = performance.now(), D = Math.hypot(x - x0, z - z0)
      return new Promise((res) => {
        const f = (now) => {
          const k = Math.min(1, (now - T0) / Math.max(1500, D * 8))
          const px = x0 + (x - x0) * k, pz = z0 + (z - z0) * k
          const a = k >= 1 ? (now - T0) / 2500 : 0, cx = px + (k >= 1 ? Math.cos(a) * 12 : 0), cz = pz + (k >= 1 ? Math.sin(a) * 12 : 0)
          s.p.x = cx; s.p.y = o.world.map.height(cx, cz) + agl; s.p.z = cz
          if (k >= 1 && now - T0 > Math.max(1500, D * 8) + ms) return res(true)
          requestAnimationFrame(f)
        }
        requestAnimationFrame(f)
      })
    },
  }
}

// ================================================================================================ the co-op room
const results = []
let P = [], N = ['Asha', 'Ravi', 'Meera', 'Kiran'], S = []
if (PARTS.some((k) => k !== 'solo')) {
  const acc = await Promise.all(N.map((n) => api('POST', '/v1/players', { name: n })))
  const W = await api('POST', '/v1/worlds', { name: 'Play night', visibility: 'invite' }, acc[0].token)
  for (const a of acc.slice(1)) await api('POST', '/v1/worlds/join', { code: W.code }, a.token)
  for (let i = 0; i < 4; i++) { P.push(await direct(await launch(), acc[i], W.id, N[i])); await sleep(1500) }
  for (const p of P) await inGame(p).catch(async () => { await p.reload({ waitUntil: 'load' }); await inGame(p, 240000) })
  for (const p of P) { await p.evaluate(DRIVER); await p.evaluate(PLANE); await p.evaluate(() => { window.__oth.setEvents?.(true) }) }
  await sleep(5000)
  S = await Promise.all(P.map(sidOf))
  console.log(`a private room of four: ${N.map((n, i) => `${n} ${S[i]}`).join(', ')}`)
}
const [A, R, M, Kp] = P
const sidN = (sid) => N[S.indexOf(sid)] ?? sid

/** an event called by the host and its start ring, and who of `drivers` drove into it (each from where they are) */
async function callAndEnter(kind, drivers, speed = 18) {
  for (const p of P) await noEvent(p, 60000)
  check((await call(A, kind)) === 'called', `Asha (host) calls ${kind}`)
  if (!(await phaseAll(P, 'call', 15000))) return null
  const e = await ev(A), course = EV.courses[kind][e.course]
  const [sx, sz] = course.start
  const far = await Promise.all(drivers.map(async (p) => { const c = await carOf(p); return Math.round(Math.hypot(c.x - sx, c.z - sz)) }))
  note(`${course.name}: its start ${far.join(' / ')} m from ${drivers.map((p) => N[P.indexOf(p)]).join(' / ')} — the call gives 60 s`)
  // (at the wheel, each — a part before may have left them on a tower's deck; and a start further than a minute's drive
  // (the room's nearest course can be 2 km off; four game tabs on one laptop drive slower than the clock): set down NEAR — 150 m of road short of it, as a player who was about —
  // so the part plays the event, not the drive; noted)
  for (const p of drivers) { const s = await stand(p); if (s.foot || s.pas) await intoOwn(p) }
  for (const [i, p] of drivers.entries()) {
    if (far[i] <= 250) continue
    const pts = await routeVia(p, [[sx, sz]])
    const n = pts.length / 2, j = Math.max(0, n - 1 - 75), k = Math.min(n - 1, j + 3)
    const [x, z, qx, qz] = [pts[j * 2], pts[j * 2 + 1], pts[k * 2], pts[k * 2 + 1]]
    await p.evaluate((x, z, h) => { const o = window.__oth; o.car.physics.follow(x, z); o.car.placeAt(x, z, h) }, x + i * 0.5, z, Math.atan2(-(qx - x), -(qz - z)))
    await sleep(600)
    note(`${N[P.indexOf(p)]} set down ${Math.round(Math.hypot(x - sx, z - sz))} m from the start (by road ~150 m)`)
  }
  // into the ring by road, each a slot of its own round its middle (a ring 14 m across its radius)
  const t0 = Date.now()
  const runs = await Promise.all(drivers.map((p, i) => driveVia(p, [[sx + Math.cos(i * 1.6) * 6, sz + Math.sin(i * 1.6) * 6]], speed, 4, 75)))
  runs.forEach((r, i) => note(`${N[P.indexOf(drivers[i])]} into the ring: ${said(r)}`))
  await sleep(1500)   // (said in, and told back)
  const en = (await ev(A))?.entrants ?? []
  note(`in after ${Math.round((Date.now() - t0) / 1000)} s: ${en.map(sidN).join(', ')}`)
  // (one who drove in and isn't listed: where they stand, and what the server says to them)
  for (const p of drivers) if (!en.includes(S[P.indexOf(p)])) note(`${N[P.indexOf(p)]} NOT IN: ${JSON.stringify(await p.evaluate(async (sx, sz) => { const o = window.__oth, e = o.events.state, c = o.car.pos; const said = e ? await o.coop.session.ask({ t: 'enter', event: e.id }).then(() => 'taken', (x) => String(x?.message ?? x)) : 'no event'; return { said, phase: e?.phase, off: +Math.hypot(c.x - sx, c.z - sz).toFixed(1), foot: o.onFoot, pas: !!o.passenger, seen: e?.entrants } }, sx, sz))}`)
  return { e, course, en, runs }
}
/** the result as the host has it, once it comes */
async function resultOf(ms = 300000) {
  const got = await A.waitForFunction(() => window.__oth.events.lastResult, { timeout: ms, polling: 250 }).then(() => true, () => false)
  const rows = got ? await A.evaluate(() => window.__oth.events.lastResult) : null
  if (rows) note(`the result: ${rows.map((r) => `${r.place || '–'} ${r.name} ${Math.round(r.score * 10) / 10} +${r.pay} ◆`).join(' · ')}`)
  return rows
}

// ================================================================================================ RACE
if (PARTS.includes('race')) {
  console.log('\n— RACE · three drive it, Meera a passenger in Kiran\'s car —')
  await mendAll(P)
  check(await sitIn(M, S[3]), 'Meera sat in Kiran\'s car before the call')
  const r0 = await callAndEnter('race', [A, R, Kp])
  if (r0) {
    const { course, en } = r0
    check(en.includes(S[2]), `Meera, a passenger in the ring, is entered (${en.includes(S[2]) ? 'yes' : 'no'})`)
    if (await runs(P, 'race')) {
      const via = [...course.points.slice(0, -1), [course.tower.x + 9, course.tower.z]]
      // the gate seen at each checkpoint: what the racer's screen shows next
      const gates = []
      const gw = setInterval(async () => { try { const g = await R.evaluate(() => window.__oth.events.gateNow); if (g && (!gates.length || gates[gates.length - 1][0] !== Math.round(g.x))) gates.push([Math.round(g.x), Math.round(g.z), g.next]) } catch { /* */ } }, 700)
      const t0 = Date.now()
      const [ra, rr, rk] = await Promise.all([driveVia(A, via, 15, 7), driveVia(R, via, 22, 7), driveVia(Kp, via, 18, 7)])
      clearInterval(gw)
      note(`driven to the tower's foot — Asha ${said(ra)}; Ravi ${said(rr)}; Kiran ${said(rk)} (${Math.round((Date.now() - t0) / 1000)} s)`)
      check(gates.length === course.points.length && gates[gates.length - 1][2] === false, `Ravi's gate moved on at each checkpoint, the flag last (${gates.length} of ${course.points.length}: ${JSON.stringify(gates)})`)
      const stand = await A.evaluate(() => window.__oth.events.stand.map((r) => ({ sid: r.sid, score: r.score, state: r.state })))
      note(`the standings at the foot: ${stand.map((r) => `${sidN(r.sid)} ${r.score.toFixed(2)}`).join(', ')}`)
      const mScore = stand.find((r) => r.sid === S[2])?.score ?? 0
      // THE LOGIC: a passenger rides — they don't race (GTA: a racer in their own car)
      check(mScore < 1, `Meera, a passenger all the way, passed no checkpoint of her own (${mScore.toFixed(2)})`)
      // up the ladder, as each arrives: out, to the ladder's foot, F
      const climb = async (p) => {
        await out(p)
        // (the race gone before the ladder: say why — the toasts, the result — rather than throw)
        const gone = await p.evaluate(() => { const o = window.__oth; return o.events.state?.target ? null : { over: !!o.events.state, toasts: window.__toasts.slice(-6), result: o.events.lastResult?.map((r) => `${r.place || '–'} ${r.name} ${r.score.toFixed(2)}`) ?? null } })
        // (over: the winner up, the thirty seconds for the rest gone by — who is placed is asked of the result below)
        if (gone?.over) { note(`${N[P.indexOf(p)]} comes to the ladder after it's over`); return }
        if (gone) { check(false, `${N[P.indexOf(p)]}: the race still on at the ladder (gone — toasts ${JSON.stringify(gone.toasts)}, result ${JSON.stringify(gone.result)})`); return }
        await p.evaluate(() => { const o = window.__oth, e = o.events.state, l = o.world.places.find((q) => Math.abs(q.x - e.target.x) < 1 && Math.abs(q.z - e.target.z) < 1) ?? o.world.places.reduce((b, q) => (Math.hypot(q.x - o.hero.pos.x, q.z - o.hero.pos.z) < Math.hypot(b.x - o.hero.pos.x, b.z - o.hero.pos.z) ? q : b)), z = 2.65 + 0.3 + 0.45 + 0.5; o.hero.appear(l.x + z * Math.sin(l.rot), l.z + z * Math.cos(l.rot), l.rot) })
        await sleep(700)
        await p.evaluate(() => window.__oth.foot())
      }
      const order = [[rr, R], [rk, Kp], [ra, A]].sort((a, b) => (a[0]?.secs ?? 1e9) - (b[0]?.secs ?? 1e9)).map((q) => q[1])
      for (const p of order) { await climb(p); await sleep(400) }
      await climb(M)
      const rows = await resultOf(120000)
      const placeOf = (i) => rows?.find((r) => r.sid === S[i])?.place ?? 0
      check(placeOf(2) === 0, `Meera (rode, never raced) not placed (place ${placeOf(2)})`)
      check(placeOf(P.indexOf(order[0])) === 1, `the first up the ladder of those who drove it wins (${N[P.indexOf(order[0])]}: ${placeOf(P.indexOf(order[0]))})`)
    }
  }
  await intoOwn(M)
}

// ================================================================================================ CLIMB
if (PARTS.includes('climb')) {
  console.log('\n— HILL CLIMB · Asha and Ravi drive up; Kiran flies his plane over the summit —')
  await mendAll(P)
  // Kiran into the air first (a plane is at the field: he takes off, carried to the start and circles over its ring)
  // (by the plane first, as in the solo part: boarded from kilometres off, the ground under it isn't there yet)
  await Kp.evaluate(() => { const o = window.__oth, q = o.plane.pos, h = o.plane.heading, x = q.x + Math.cos(h) * 9, z = q.z - Math.sin(h) * 9; o.car.physics.follow(x, z); o.car.placeAt(x, z, h) })
  await sleep(2500)
  await out(Kp)
  const up = await Kp.evaluate(() => window.__fly.up())
  check(up, 'Kiran airborne in his plane')
  const r0 = await callAndEnter('climb', [A, R])
  if (r0) {
    const { course } = r0
    const [sx, sz] = course.start, [px, pz] = course.peak
    if (up) await Kp.evaluate((x, z) => window.__fly.to(x, z, 25, 2500), sx, sz)
    await sleep(2500)
  const en = (await ev(A))?.entrants ?? []
    note(`entrants: ${en.map(sidN).join(', ')}`)
    // THE LOGIC: a plane over the ring is not "driven into" it (nor any event's)
    check(!en.includes(S[3]), `Kiran, flying over the start ring, not entered (${en.includes(S[3]) ? 'he IS' : 'not'})`)
    if (await runs(P.slice(0, 2), 'climb')) {
      const flyOver = up ? Kp.evaluate((x, z) => window.__fly.to(x, z, 20, 6000), px, pz) : Promise.resolve()
      const [ra, rr] = await Promise.all([driveStraight(A, px, pz, 8, 4, 150), driveStraight(R, (sx + px) / 2, (sz + pz) / 2, 8, 4, 150), flyOver])
      note(`Asha up the hill: ${said(ra)}; Ravi halfway: ${said(rr)}`)
      const rows = await resultOf(200000)
      const kRow = rows?.find((r) => r.sid === S[3])
      check(!kRow || kRow.place !== 1, `the plane over the summit didn't win it (${kRow ? `place ${kRow.place}, ${Math.round(kRow.score)} m` : 'not in it'})`)
      const aRow = rows?.find((r) => r.sid === S[0])
      check(aRow?.place === 1, `Asha, who drove to the top, wins (${aRow?.place}, ${Math.round(aRow?.score ?? 0)} m)`)
    }
  }
  if (up) await Kp.evaluate(() => { const o = window.__oth, pl = o.plane; pl.pilot = null; pl.reset?.(); const s = pl.sim; s.place(s.p.x, s.p.z, s.heading); s.jumped?.() })
  await sleep(1500)
  await Kp.evaluate(() => window.__oth.leavePlane())
  await sleep(2500)
  await Kp.evaluate(() => { const o = window.__oth; if (o.onFoot) { const c = o.car.pos; o.hero.appear(c.x + 3, c.z, 0) } })
  await intoOwn(Kp)
}

// ================================================================================================ KING
if (PARTS.includes('king')) {
  console.log('\n— KING OF THE HILL · three cars fight for the ring, Meera a passenger in Ravi\'s —')
  await mendAll(P)
  check(await sitIn(M, S[1]), 'Meera sat in Ravi\'s car')
  const r0 = await callAndEnter('king', [A, R, Kp])
  if (r0 && (await runs(P, 'king'))) {
    const [tx, tz] = r0.course.top
    // all three drive up into the ring
    const runs = await Promise.all([driveVia(A, [[tx, tz]], 12, 3, 120), driveVia(R, [[tx + 4, tz]], 12, 3, 120), driveVia(Kp, [[tx - 4, tz]], 12, 3, 120)])
    note(`up to the ring: ${runs.map((r, i) => `${N[[0, 1, 3][i]]} ${said(r)}`).join('; ')}`)
    await sleep(4000)
    const sc1 = await A.evaluate(() => window.__oth.events.stand.map((r) => [r.sid, r.score]))
    check(sc1.every(([, s]) => s < 0.5), `three in the ring: nobody king (${sc1.map(([s, v]) => `${sidN(s)} ${v.toFixed(1)}`).join(', ')})`)
    // Asha and Kiran drive off down; Ravi (Meera with him) holds it
    const off = (p, dx) => driveStraight(p, tx + dx, tz + 60, 10, 4, 40)
    await Promise.all([off(A, 50), off(Kp, -50)])
    await sleep(8000)
    const sc2 = await A.evaluate(() => window.__oth.events.stand.map((r) => [r.sid, r.score]))
    const rv = sc2.find(([s]) => s === S[1])?.[1] ?? 0, mv = sc2.find(([s]) => s === S[2])?.[1] ?? 0
    check(rv >= 5, `Ravi alone in the ring: king (${rv.toFixed(1)} s)`)
    check(mv < 0.5, `Meera, his passenger, holds nothing (${mv.toFixed(1)} s)`)
    // Asha back in, PUSHES: she drives at him
    const push = await driveVia(A, [[tx, tz]], 9, 1, 25)
    await sleep(5000)
    const sc3 = await A.evaluate(() => window.__oth.events.stand.map((r) => [r.sid, r.score]))
    note(`Asha back at him (${said(push)}): ${sc3.map(([s, v]) => `${sidN(s)} ${v.toFixed(1)}`).join(', ')}`)
    await Promise.all([off(A, 50)])
    await resultOf(240000)
  }
  await intoOwn(M)
}

// ================================================================================================ HIDE
if (PARTS.includes('hide')) {
  console.log('\n— HIDE & SEEK · the hider drives off by road; the seekers drive after —')
  await mendAll(P)
  const r0 = await callAndEnter('hide', [A, R, Kp])
  if (r0 && (await runs([A, R, Kp], 'hide'))) {
    const e = await ev(A), hi = S.indexOf(e.hider), H = P[hi]
    note(`${N[hi]} hides`)
    const course = r0.course, [sx, sz] = course.start
    // away by road, ~180 m (inside the ground)
    const spot = await H.evaluate((sx, sz, b) => {
      const o = window.__oth
      for (let r = 150; r < b - 20; r += 10) for (let a = 0; a < 16; a++) { const x = sx + Math.cos(a * 0.39) * r, z = sz + Math.sin(a * 0.39) * r; if (o.routeOf(sx, sz, x, z).length > 4 && o.map.waterAt(x, z) === null) return [x, z] }
      return null
    }, sx, sz, K.hide.bounds)
    const hr = spot ? await driveVia(H, [spot], 14, 5, 44) : null
    note(`the hider off by road: ${said(hr)}`)
    const seekers = [0, 1, 3].filter((i) => i !== hi)
    await P[seekers[0]].waitForFunction(() => !window.__oth.car.held, { timeout: 60000, polling: 250 }).catch(() => {})
    // a seeker drives to where the hider is (as one who spotted them): the tag
    const hp = await carOf(H)
    const sr = await driveVia(P[seekers[0]], [[hp.x + 4, hp.z]], 16, 3, 120)
    note(`${N[seekers[0]]} after them: ${said(sr)}`)
    const rows = await resultOf(60000)
    check(rows?.find((r) => r.sid === S[seekers[0]])?.place === 1, `the seeker who drove to them found them first (${rows?.find((r) => r.sid === S[seekers[0]])?.place})`)
  }
}

// ================================================================================================ CONVOY
if (PARTS.includes('convoy')) {
  console.log('\n— CONVOY · Asha (Meera with her) and Ravi together, Kiran far behind —')
  await mendAll(P)
  check(await sitIn(M, S[0]), 'Meera sat in Asha\'s car')
  const r0 = await callAndEnter('convoy', [A, R, Kp])
  if (r0 && (await runs(P, 'convoy'))) {
    const via = r0.course.points
    const late = (async () => { await sleep(35000); return driveVia(Kp, via, 13, 8, 500) })()
    const [ra, rr, rk] = await Promise.all([driveVia(A, via, 13, 8, 500), (async () => { await sleep(1500); return driveVia(R, via, 13, 8, 500) })(), late])
    note(`the convoy — Asha ${said(ra)}; Ravi ${said(rr)}; Kiran ${said(rk)}`)
    const rows = await resultOf(120000)
    const pl = (i) => rows?.find((r) => r.sid === S[i])
    check(pl(0)?.place && pl(1)?.place && pl(0).place <= 3 && pl(1).place <= 3, `Asha and Ravi, together all the way, placed (${pl(0)?.place}, ${pl(1)?.place})`)
    check((pl(2)?.score ?? 0) >= (pl(3)?.score ?? 0), `Meera, with Asha, counted as together (by the spec: a passenger is in the convoy) — ${Math.round(pl(2)?.score ?? 0)} s vs Kiran's ${Math.round(pl(3)?.score ?? 0)} s`)
  }
  await intoOwn(M)
}

// ================================================================================================ DROP
if (PARTS.includes('drop')) {
  console.log('\n— DROP RACE · accepted by Y: Asha in her car, Ravi on foot, Meera a passenger in Kiran\'s —')
  await mendAll(P)
  await out(R)
  await heroTo(R, (await carOf(R)).x + 25, (await carOf(R)).z)
  check(await sitIn(M, S[3]), 'Meera sat in Kiran\'s car')
  for (const p of P) await noEvent(p, 60000)
  check((await call(A, 'drop')) === 'called', 'Asha (host) offers a drop race')
  if (await phaseAll(P, 'call', 15000)) {
    for (const p of P) { await p.bringToFront(); await p.keyboard.press('KeyY'); await sleep(400) }
    await A.waitForFunction(() => window.__oth.events?.state?.entrants?.length === 4, { timeout: 8000, polling: 100 }).catch(() => {})
  const en = (await ev(A))?.entrants ?? []
    check(en.length === 4, `Y on each: all four accepted (${en.map(sidN).join(', ')})`)
    if (await phaseAll(P, 'count', 70000)) {
      await sleep(4500)
      const e = await ev(A), course = EV.courses.drop[e.course], ents = e.entrants
      const st = await Promise.all(P.map(stand)), at = await Promise.all(P.map(carOf))
      P.forEach((_, i) => {
        const g = course.grid[ents.indexOf(S[i])], off = g ? Math.hypot(at[i].x - g[0], at[i].z - g[1]) : 99
        check(!st[i].foot && !st[i].pas && off < 3, `${N[i]} at the wheel of their own car on their grid slot (${st[i].foot ? 'ON FOOT' : st[i].pas ? 'STILL A PASSENGER' : 'driving'}, ${off.toFixed(1)} m off)`)
      })
      if (await runs(P, 'drop')) {
        const bx = course.boxes.map((b) => [b[0], b[1]])
        const runs = await Promise.all([driveVia(A, bx, 16, 8, 400), driveVia(R, bx, 21, 8, 400), driveVia(M, bx, 18, 8, 400), driveVia(Kp, bx, 13, 8, 400)])
        note(`through the boxes: ${runs.map((r, i) => `${N[i]} ${said(r)}`).join('; ')}`)
        const rows = await resultOf(120000)
        const order = runs.map((r, i) => [r?.ok ? r.secs : 1e9, i]).sort((a, b) => a[0] - b[0]).map((q) => q[1])
        check(rows && rows.find((r) => r.sid === S[order[0]])?.place === 1, `the first through the last box wins (${N[order[0]]}: ${rows?.find((r) => r.sid === S[order[0]])?.place})`)
      }
    }
  }
}

if (P.length) {
  for (const b of browsers) await b.close()
  browsers.length = 0
}

// ================================================================================================ A COURSE DRIVEN ALONE
// PARTS=course COURSE=race:Lookout Peak — the course driven alone in solo play from its start, every stuck place logged
// (the slope, the speed, the gear) and shot
if (PARTS.includes('course')) {
  const [kind, name] = (process.env.COURSE || 'race:Lookout Peak').split(':')
  const course = EV.courses[kind].find((c) => c.name.startsWith(name))
  console.log(`\n— ${kind} · ${course.name} driven alone —`)
  const b = await launch()
  const p = await b.newPage()
  watch(p, 'solo')
  await p.goto(`${BASE}/?tier=low&tour=0&save=0&intro=0&solorace=0`, { waitUntil: 'load' })
  await p.waitForFunction(() => window.__oth?.ready, { timeout: 180000, polling: 500 })
  await p.evaluate(DRIVER)
  const [sx, sz] = course.start, h = course.heading ?? 0
  await p.evaluate((x, z, h) => { const o = window.__oth; o.car.physics.follow(x, z); o.car.placeAt(x, z, h) }, sx, sz, h)
  await sleep(5000)
  let n = 0
  await p.exposeFunction('__shot', async () => { n++; if (n <= 8) await p.screenshot({ path: `${outDir}/stuck${n}.png` }) })
  await p.evaluate(() => { window.__drv.onStuck = () => window.__shot() })
  const via = kind === 'race' ? course.points : kind === 'drop' ? course.boxes.map((q) => [q[0], q[1]]) : course.points
  const SPEED = +(process.env.SPEED || 16)
  const r = await driveVia(p, via, SPEED, 6, 900)
  console.log(said(r))
  for (const l of await p.evaluate(() => window.__drv.log)) console.log('  stuck', JSON.stringify(l))
  console.log(`limit ${Math.round(course.limitTicks / 20)} s for ${course.road ?? course.len} m`)
  await b.close()
}

// ================================================================================================ SOLO
if (PARTS.includes('solo')) {
  console.log('\n— SOLO · the time race —')
  const b = await launch()
  const p = await b.newPage()
  watch(p, 'solo')
  await p.evaluateOnNewDocument(toastHook)
  await p.goto(`${BASE}/?tier=low&tour=0&save=0&intro=0&solorace=1`, { waitUntil: 'load' })
  await p.waitForFunction(() => window.__oth?.ready, { timeout: 180000, polling: 500 })
  await p.evaluate(DRIVER); await p.evaluate(PLANE)
  await sleep(4000)
  const sr = () => p.evaluate(() => { const r = window.__oth.soloRace?.state; return r ? { phase: r.phase, x: r.x, z: r.z, to: r.to, limit: Math.round(r.limit), left: r.left, pay: r.pay } : null })
  const offer = async () => { for (let k = 0; k < 8; k++) { await p.evaluate(() => window.__oth.soloRace.offer()); await sleep(1500); const r = await sr(); if (r) return r } return null }
  const titleNow = () => p.evaluate(() => { const t = document.querySelector('.oth-event-splash.oth-solo.on, .oth-solo.oth-event-splash.on'); return t ? t.textContent : '' })
  const coinsNow = () => p.evaluate(() => window.__oth.coins)
  // 1 · accepted (Y), driven there by road
  {
    const o1 = await offer()
    check(o1?.phase === 'offer', `an offer: to ${o1?.to}, ${o1?.limit} s, ${o1?.pay} ◆`)
    await p.bringToFront(); await p.keyboard.press('KeyY'); await sleep(600)
    const a = await sr()
    check(a?.phase === 'run', 'Y: accepted, the clock runs')
    const c0 = await coinsNow()
    const r = await driveVia(p, [[a.x, a.z]], 22, 6, (a.limit ?? 60) + 10)
    note(`driven there: ${said(r)} (allowed ${a.limit} s)`)
    await sleep(1500)
    const c1 = await coinsNow(), after = await sr()
    check(r.ok && r.secs < a.limit ? c1 - c0 >= a.pay : true, `there in time: paid ${c1 - c0} ◆ (offered ${a.pay}) — ${r.ok ? Math.round(r.secs) + ' s of ' + a.limit : 'not there'}`)
    check(!after || after.phase !== 'run', 'the race over once there')
  }
  // 2 · N declines; 3 · unanswered, it goes
  {
    await offer(); await p.keyboard.press('KeyN'); await sleep(800)
    check(!(await sr()) || (await sr()).phase !== 'run', 'N: declined')
    const o3 = await offer()
    if (o3?.phase === 'offer') { await sleep(21500); check(!(await sr()) || (await sr()).phase !== 'offer', 'unanswered 20 s: the offer gone') }
  }
  // 4 · accepted, then a TELEPORT to a tower from the map (the region unlocked first)
  {
    const o = await offer(); await p.keyboard.press('KeyY'); await sleep(600)
    const a = await sr()
    const tp = await p.evaluate((x, z) => {
      const o = window.__oth
      // the tower nearest the finish (its region unlocked, as a player who's climbed it)
      let best = null, bd = 1e18
      for (let i = 0; i < o.regions.list.length; i++) { const t = o.towerOf(i); if (!t) continue; const d = Math.hypot(t.x - x, t.z - z); if (d < bd) { bd = d; best = i } }
      if (best === null) return 'no tower'
      o.unlockRegion(best)
      const t = o.world.places.find((q) => q.id === o.regions.list[best].tower)
      return t ? (o.teleportTower(t) ?? 'teleported') : 'no landmark'
    }, a.x, a.z)
    await sleep(2500)
    const s2 = await sr()
    note(`a teleport mid-race: "${tp}" — the race ${s2 ? s2.phase : 'gone'}`)
    check(typeof tp === 'string' && /race/i.test(tp), `a teleport mid-race is refused, as GTA's fast travel in a mission ("${tp}")`)
    await p.evaluate(() => window.__oth.soloRace.callOff())
    await sleep(800)
  }
  // 5 · the car driven up by the plane, a long race offered (300 s), then FLOWN there
  {
    await intoOwn(p)
    await p.evaluate(() => { const o = window.__oth, q = o.plane.pos, h = o.plane.heading; o.car.placeAt(q.x + Math.cos(h) * 9, q.z - Math.sin(h) * 9, h) })
    await sleep(2500)
    let a = null
    for (let k = 0; k < 6 && !a; k++) { await p.evaluate(() => window.__oth.soloRace.offer(300)); await sleep(1200); a = await sr() }
    await p.keyboard.press('KeyY'); await sleep(600)
    a = await sr()
    note(`a ${a?.limit} s race to ${a?.to}, ${Math.round(Math.hypot(a.x - (await carOf(p)).x, a.z - (await carOf(p)).z))} m off`)
    const up = await p.evaluate(() => window.__fly.up())
    if (up) await p.evaluate((x, z) => window.__fly.to(x, z, 25, 3000), a.x, a.z)
    await sleep(1500)
    note(`up ${up}; the plane ${JSON.stringify(await p.evaluate((x, z) => { const o = window.__oth, s = o.plane.sim; return { d: Math.round(Math.hypot(s.p.x - x, s.p.z - z)), agl: Math.round(s.p.y - o.world.map.height(s.p.x, s.p.z)), flying: o.flying } }, a.x, a.z))}`)
    const s2 = await sr(), t = await titleNow()
    note(`flown to the finish: the race ${s2 ? s2.phase : 'over'} · "${t}"`)
    check(up && s2?.phase === 'run' && !/made it/i.test(t), `flying there doesn't win a time race (a race is driven) — "${t}"`)
    await p.evaluate(() => { const o = window.__oth, pl = o.plane; pl.pilot = null; pl.reset?.(); const s = pl.sim; s.place(s.p.x, s.p.z, s.heading); s.jumped?.() })
    await sleep(1500); await p.evaluate(() => window.__oth.leavePlane()); await sleep(2500)
    await p.evaluate(() => window.__oth.soloRace.callOff())
  }
  // 6 · accepted, then the car's ENGINE KILLED (what a wreck is since 2026-12-14: Damage.percent 100)
  {
    check(await intoOwn(p), 'back at the wheel')
    await p.evaluate(() => { const o = window.__oth; o.car.damage?.repair() })
    let a = null
    for (let k = 0; k < 6 && !a; k++) { await p.evaluate(() => window.__oth.soloRace.offer(90)); await sleep(1200); a = await sr() }
    await p.keyboard.press('KeyY'); await sleep(600)
    const wr = await p.evaluate(() => { const o = window.__oth, d = o.car.damage; if (!d) return 'no damage model'; d.engine = 0; return d.dead ? 'dead (the engine)' : `hit (${d.percent})` })
    await sleep(2500)
    const s2 = await sr(), t = await titleNow()
    note(`the car ${wr}, ${(await stand(p)).foot ? 'ON FOOT' : 'at the wheel'}: the race ${s2 ? s2.phase : 'over'} · "${t}"`)
    check(!s2 && /broke down/i.test(t), `a car that can't go on ends the race — GTA's "vehicle destroyed" ("${t}")`)
    await p.evaluate(() => { window.__oth.soloRace.callOff(); window.__oth.car.damage?.repair() })
  }
  await b.close()
}

check(!errs.length, `no page errors (${errs.length}${errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''})`)
for (const b of browsers) await b.close()
server.kill('SIGINT')
console.log(ok ? 'ALL GOOD' : 'SOME FAILED')
process.exit(ok ? 0 : 1)
