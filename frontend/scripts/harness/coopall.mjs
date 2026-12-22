// coopall.mjs [outDir] — EVERY EVENT, PLAYED TO ITS RESULT, IN A PRIVATE SESSION AND IN A PUBLIC ONE (2026-12-03, the
// user: "check each in co-op and make sure all works … I'm going to make it live"; "test private and public event as
// well"). Three players, each in a browser of their own. In each session, one after another:
//   RACE · HILL CLIMB · KING OF THE HILL · HIDE & SEEK · CONVOY · DROP RACE
// PRIVATE (an invite-only session): the host calls each (a guest can't); PUBLIC (matchmade): nobody can — the room
// calls its own (brought forward, of the kind wanted, by the server's admin — `/v1/admin/event` `kind`).
// Every event, on every screen: the call (the same event, its card), everyone in (the ring, or Y to a drop race's
// offer), the count with the cars held, GO, the event played so its places are known beforehand, THE RESULT — the
// same rows on every screen, the places, each one's pay and their purses — and then nothing running, the cars free.
// A CONNECTION DROPPED mid-event (the socket closed: the game reconnects with a new session id) — in the king of the
// hill, and the hider's in the public hide & seek: back within 15 s, still in it.
// What each earned (the account's record: played, won, the titles). The frames: rAF gaps over 100 ms while each ran
// (three browsers on one machine — a guide, not a mark). No page errors.
//   node scripts/harness/coopall.mjs <outdir>    env: PORT (5200), SERVER (the release binary), SESSIONS (private,public),
//   KINDS (race,climb,king,hide,convoy,drop), PUB_AT (x,z: where the public room plays — default the outland, 4151,-2287)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'

const out = process.argv[2] ?? 'coopall'
fs.mkdirSync(out, { recursive: true })
const PORT = process.env.PORT || 5200, BASE = `http://localhost:${PORT}`
const SERVER = process.env.SERVER || '../backend/target/release/overhill-server'
// (GAME_PORT — the game server's: two runs at once, each its own — SESSIONS=private / SESSIONS=public, a preview each with OVERHILL_SERVER)
const GAME_PORT = process.env.GAME_PORT || 5280
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const SESSIONS = (process.env.SESSIONS || 'private,public').split(',')
const KINDS = (process.env.KINDS || 'race,climb,king,hide,convoy,drop').split(',')
const PUB_AT = (process.env.PUB_AT || '4151,-2287').split(',').map(Number)
// (PIN=climb:0,king:0 — a public room's events on these courses: one that went wrong, played again)
const PIN = Object.fromEntries((process.env.PIN || '').split(',').filter(Boolean).map((q) => q.split(':')).map(([k, c]) => [k, Number(c)]))
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const fails = []
let where = ''
const check = (c, what) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${what}`); if (!c) { ok = false; fails.push(`${where}: ${what}`) } return c }
const EV = JSON.parse(fs.readFileSync(new URL('../../../proto/events.json', import.meta.url), 'utf8'))
const PAY = EV.rules.pay, DP = EV.kinds.drop
const TITLE = { race: 'Trail Runner', climb: 'Summit Hand', king: 'Hill King', hide: 'Ghost', drop: 'Courier', convoy: 'Trail Boss' }
const NAME = { race: 'Race to the tower', climb: 'Hill climb', king: 'King of the hill', hide: 'Hide & seek', convoy: 'Convoy', drop: 'Drop race' }
const ADMIN = 'the-harness-admin-token'

// ---- the server (a scratch database)
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'oth-all-'))
const server = spawn(SERVER, [], { env: { ...process.env, OVERHILL_ADDR: `127.0.0.1:${GAME_PORT}`, OVERHILL_DB: path.join(tmp, 'game.db'), OVERHILL_MAPS: path.resolve('public/oth'), OVERHILL_DRAIN_SECS: '0', OVERHILL_ADMIN: ADMIN, RUST_LOG: 'warn' }, stdio: ['ignore', 'inherit', 'inherit'] })
process.on('exit', () => { try { server.kill('SIGKILL') } catch { /* (gone) */ } })
for (let i = 0; i < 100; i++) { try { if ((await fetch(`http://127.0.0.1:${GAME_PORT}/health`)).ok) break } catch { /* (not up yet) */ } await sleep(100) }

const api = async (method, p, body, token) => {
  const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined })
  const j = await r.json().catch(() => null)
  if (!r.ok) throw new Error(`${method} ${p}: ${r.status} ${JSON.stringify(j)}`)
  return j
}
const admin = (body) => fetch(`http://127.0.0.1:${GAME_PORT}/v1/admin/event`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${ADMIN}` }, body: JSON.stringify(body) })
const errs = [], browsers = []
const launch = async () => {
  const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 300000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--window-size=960,540', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], defaultViewport: { width: 960, height: 540 } })
  browsers.push(b)
  return b
}
/** A player straight into world `id`: every toast kept (window.__toasts), the frames' gaps counted (window.__gap). */
const direct = async (b, acct, id, who) => {
  const p = (await b.pages())[0] ?? await b.newPage()
  p.on('pageerror', (e) => { if (/AudioContext/.test(e.message)) return; errs.push(`${who}: ${e.message}`); console.log(`[${who} pageerror]`, e.message) })
  p.on('console', (m) => { if (m.type() === 'error') { const t = m.text(); if (!/favicon|ERR_|404|502|500|503|WebSocket|AudioContext/.test(t)) { errs.push(`${who}: ${t.slice(0, 200)}`); console.log(`[${who}]`, t.slice(0, 240)) } } })
  await p.evaluateOnNewDocument((a) => {
    localStorage.setItem('overhill.player.v1', JSON.stringify(a))
    window.__toasts = []
    let last = ''
    new MutationObserver(() => { const t = document.querySelector('.oth-toast'); const s = t?.classList.contains('on') ? t.textContent : ''; if (s && s !== last) window.__toasts.push(s); last = s ?? '' }).observe(document, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class'] })
    window.__gap = { n: 0, over100: 0, max: 0, big: [] }
    let t0 = 0
    const f = (t) => { if (t0) { const d = t - t0; const g = window.__gap; g.n++; if (d > 100) g.over100++; if (d > g.max) g.max = d; if (d > 700) g.big.push(`${Math.round(d)} ms at ${new Date().toISOString().slice(14, 22)} after "${(window.__toasts.at(-1) ?? '').slice(0, 50)}"${window.__oth?.climb ? ' (climbing)' : ''}${window.__oth?.onFoot ? ' (on foot)' : ''}`) } t0 = t; requestAnimationFrame(f) }
    requestAnimationFrame(f)
  }, acct)
  await p.goto(`${BASE}/?coop=${id}&tier=low&tour=0&save=0&companion=off`, { waitUntil: 'load' })
  return p
}
const inGame = (p, ms = 180000) => p.waitForFunction(() => window.__oth?.ready && window.__oth.coop && !window.__oth.coop.session.closed, { timeout: ms, polling: 500 })
const up = async (p) => { await inGame(p).catch(async () => { await p.reload({ waitUntil: 'load' }); await inGame(p, 240000) }) }
const sawToast = async (p, re, ms = 6000) => { for (let t = 0; t < ms; t += 200) { if ((await p.evaluate(() => window.__toasts.slice())).some((x) => re.test(x))) return true; await sleep(200) } return false }
const put = async (p, x, z, ms = 350, h = 0) => { await p.evaluate((x, z, h) => window.__oth.car.placeAt(x, z, h), x, z, h); await sleep(ms) }
const sidOf = (p) => p.evaluate(() => window.__oth.coop.session.me.sid)
const coins = (p) => p.evaluate(() => window.__oth.coins)
const ev = (p) => p.evaluate(() => { const s = window.__oth.events?.state; return s ? { id: s.id, kind: s.kind, phase: s.phase, course: s.course, left: s.left, entrants: s.entrants, hider: s.hider, target: s.target } : null })
const card = (p) => p.evaluate(() => { const c = document.querySelector('.oth-event:not(.oth-solo)'); return c?.classList.contains('on') ? { title: `${c.querySelector('b').textContent} · ${c.querySelector('small').textContent}`, line: c.querySelector('span').textContent, clock: c.querySelector('em').textContent, mine: c.classList.contains('mine') } : null })
const phaseAll = (ps, want, ms = 30000) => Promise.all(ps.map((p) => p.waitForFunction((want) => window.__oth.events?.state?.phase === want, { timeout: ms, polling: 100 }, want).then(() => true, () => false))).then((r) => r.every(Boolean))
const noEvent = (p, ms = 30000) => p.waitForFunction(() => !window.__oth.events?.state, { timeout: ms, polling: 200 }).then(() => true, () => false)
const call = (p, kind) => p.evaluate((kind) => window.__oth.coop.session.callEvent(kind).then(() => 'called', (e) => e.message), kind)
const board = (p) => p.evaluate(() => [...document.querySelectorAll('.oth-event-stand div')].map((d) => d.textContent).join(' | '))
/** The road through a spot: three places along it, 9 m apart, facing along it. */
const lineUp = (p, st) => p.evaluate((st) => {
  const m = window.__oth.world.map.meta, L = [...(m.trails?.lines ?? []), ...(m.outland?.trails?.lines ?? [])]
  let bl = null, bk = 0, bd = 1e9
  for (const l of L) for (let k = 0; k < l.length; k++) { const d = Math.hypot(l[k][0] - st[0], l[k][1] - st[1]); if (d < bd) { bd = d; bl = l; bk = k } }
  const a = bl[Math.max(0, bk - 2)], c = bl[Math.min(bl.length - 1, bk + 2)]
  let dx = c[0] - a[0], dz = c[1] - a[1]; const n = Math.hypot(dx, dz) || 1; dx /= n; dz /= n
  const h = Math.atan2(-dx, -dz), o = bl[bk]
  return [0, 9, -9].map((d) => [o[0] + dx * d, o[1] + dz * d, h])
}, st)
/** A road point `lo`–`hi` m from a spot (the hider's hiding place). */
const roadAway = (p, st, lo, hi) => p.evaluate((st, lo, hi) => {
  const m = window.__oth.world.map.meta, L = [...(m.trails?.lines ?? []), ...(m.outland?.trails?.lines ?? [])]
  let best = null
  for (const l of L) for (const q of l) { const d = Math.hypot(q[0] - st[0], q[1] - st[1]); if (d >= lo && d <= hi && window.__oth.world.map.waterAt(q[0], q[1]) === null) { best = q; break } }
  return best ?? [st[0] + (lo + hi) / 2, st[1]]
}, st, lo, hi)
/** Back in their own car, whatever they were doing (on a ladder, on foot, a note open). */
const ensureCar = async (p) => {
  // (a car battered by the harness's hops — set down 40 m at a time up a peak, it lands hard: the engine burns, it goes
  //  up and throws its driver out — mended first, as at a repair shop: the others are told)
  await p.evaluate(() => { const d = window.__oth.car.damage; if (d && (!d.whole || d.dead || d.wrecked)) { d.repair(); window.__oth.car.peakDv = 0 } })
  for (let i = 0; i < 40 && (await p.evaluate(() => !!window.__oth.climb || window.__oth.camHeld)); i++) {
    if (await p.evaluate(() => !window.__oth.camHeld && window.__oth.climb?.atTop)) await p.evaluate(() => window.__oth.foot())
    await sleep(1000)
  }
  for (let i = 0; i < 6 && (await p.evaluate(() => window.__oth.onFoot)); i++) {
    await p.waitForFunction(() => window.__oth.hero.state === 'move' && !window.__oth.busy.cut, { timeout: 15000, polling: 200 }).catch(() => {})
    // (by the driver's side — or, a try that boarded another's car parked nearer, the other: F rides with them when
    //  theirs is the nearer car; out of it first)
    // (two tries done and still out: another's car parked against our door after the last event (a race up Cinder Top
    //  ends with two cars side by side there) — F at our door rides with them, the nearer car, as the game means: ours
    //  set down 10 m off first)
    if (i >= 2) { await p.evaluate((s) => { const o = window.__oth, c = o.car, h = c.sim.heading; c.placeAt(c.pos.x + Math.cos(h) * 10 * s, c.pos.z - Math.sin(h) * 10 * s, h) }, i % 2 ? -1 : 1); await sleep(1500) }
    // (2026-12-12: at its driver's door, from the car's own frame — a car left tilted against a tower's pad had its door
    //  farther than F reaches from 2.2 m off its middle by the heading; the other side on the odd tries)
    await p.evaluate((s) => {
      const o = window.__oth, c = o.car, d = c.driverDoor, h = c.sim.heading
      if (d && s > 0) { const at = d.hinge.clone().setX(d.hinge.x - 1.2).setZ(d.hinge.z + d.length * 0.5).applyMatrix4(c.root.matrixWorld); o.hero.appear(at.x, at.z, h) }
      else o.hero.appear(c.pos.x - Math.cos(h) * 2.2 * s, c.pos.z + Math.sin(h) * 2.2 * s, h)
    }, i % 2 ? -1 : 1)
    await sleep(600)
    if (/^Ride with/.test(await p.evaluate(() => window.__oth.actionNow ?? ''))) { await p.evaluate((s) => { const o = window.__oth, c = o.car, h = c.sim.heading; o.hero.appear(c.pos.x - Math.cos(h) * 2.2 * s, c.pos.z + Math.sin(h) * 2.2 * s, h) }, i % 2 ? 1 : -1); await sleep(600) }
    await p.evaluate(() => window.__oth.foot())
    await p.waitForFunction(() => !window.__oth.onFoot || !!window.__oth.passenger, { timeout: 12000, polling: 200 }).catch(() => {})
    if (await p.evaluate(() => !!window.__oth.passenger)) { await p.evaluate(() => window.__oth.foot()); await p.waitForFunction(() => !window.__oth.passenger, { timeout: 12000, polling: 200 }).catch(() => {}) }
    // (why not, if not: what F offered there, the hero's state, how far the door)
    if (process.env.PROBE && await p.evaluate(() => window.__oth.onFoot && !window.__oth.passenger)) console.log('   PROBE', JSON.stringify(await p.evaluate(async () => {
      const o = window.__oth, h = o.hero, c = o.car, d = c.driverDoor
      const at = d.hinge.clone().setX(d.hinge.x - 1.2).setZ(d.hinge.z + d.length * 0.5).applyMatrix4(c.root.matrixWorld)
      const P = h.pos, set0 = P.set.bind(P), copy0 = P.copy.bind(P), who = new Map()
      const note = () => { const k = (new Error().stack || '').split('\n').slice(2, 5).map((l) => l.trim().replace(/https?:\/\/[^/]+/, '').replace(/\?[^:]*/, '')).join(' < '); who.set(k, (who.get(k) || 0) + 1) }
      P.set = (...a) => { note(); return set0(...a) }; P.copy = (v) => { note(); return copy0(v) }
      h.appear(at.x, at.z, c.sim.heading)
      const t = [[+P.x.toFixed(2), +P.z.toFixed(2)]]
      for (let i = 0; i < 20; i++) { await new Promise((r) => requestAnimationFrame(r)); t.push([+P.x.toFixed(2), +P.z.toFixed(2)]) }
      delete P.set; delete P.copy
      return { want: [+at.x.toFixed(2), +at.z.toFixed(2)], t: t.filter((_, i) => i % 4 === 0), who: [...who].slice(0, 8), act: o.actionNow }
    })))
    if (await p.evaluate(() => window.__oth.onFoot)) console.log(`   (still on foot: ${JSON.stringify(await p.evaluate(() => { const o = window.__oth; return { act: o.actionNow, state: o.hero.state, cut: !!o.busy?.cut, busy: o.busy, ev: o.events?.state ? { phase: o.events.state.phase, kind: o.events.state.kind } : null, held: o.car.held, garage: !!o.garage, heroDown: o.hero.isDown, carY: +o.car.pos.y.toFixed(1), heroY: +o.hero.pos.y.toFixed(1), up: o.car.root.matrixWorld.elements[5].toFixed(2), door: (() => { const d = o.car.driverDoor; if (!d) return null; const a = d.hinge.clone().setX(d.hinge.x - 0.4).setZ(d.hinge.z + d.length * 0.5).applyMatrix4(o.car.root.matrixWorld); return [Math.round(a.x), Math.round(a.z)] })(), car: [Math.round(o.car.pos.x), Math.round(o.car.pos.z)], hero: [Math.round(o.hero.pos.x), Math.round(o.hero.pos.z)] } }))})`)
  }
  await p.waitForFunction(() => !window.__oth.onFoot && !window.__oth.busy.cut, { timeout: 20000, polling: 200 }).catch(() => {})
  await p.evaluate(() => { if (window.__oth.survey?.noteOpen) document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape' })) })
}
/** The socket dropped (a phone's signal gone a moment): its game reconnects by itself, a new session id. */
const blip = async (p) => {
  const before = await sidOf(p)
  await p.evaluate(() => window.__oth.coop.session.ws.close())
  await p.waitForFunction((b) => { const s = window.__oth.coop.session; return !s.reconnecting && !s.closed && s.me.sid !== b }, { timeout: 30000, polling: 200 }, before).catch(() => {})
  return { before, after: await sidOf(p) }
}
const mk = (n) => api('POST', '/v1/players', { name: n })

// ================================================================================================ one event
async function play(S, kind) {
  const { P, N, mode } = S
  const [A, B, C] = P
  where = `${mode} ${kind}`
  console.log(`\n— ${mode} · ${NAME[kind]} —`)
  for (const p of P) await ensureCar(p)
  await sleep(800)
  // (each one's state going in: in their car, nothing else — and as the others see them)
  const st0 = await Promise.all(P.map((p) => p.evaluate(() => { const o = window.__oth; return { foot: o.onFoot, climb: o.climb ? o.climb.phase ?? 'on' : null, pass: !!o.passenger, cam: o.camHeld } })))
  const kinds0 = await P[0].evaluate(() => [...window.__oth.coop.remotes.avatars.values()].map((a) => `${a.r.name}:${a.kind}`).join(' '))
  if (st0.some((q) => q.foot || q.climb || q.pass || q.cam)) console.log(`   (going in: ${st0.map((q, i) => `${N[i]} ${JSON.stringify(q)}`).join(' · ')} · as ${N[0]} sees them: ${kinds0})`)
  check(st0.every((q) => !q.foot && !q.climb && !q.pass), `everyone in their own car going in (as ${N[0]} sees them: ${kinds0})`)
  const before = await Promise.all(P.map(coins)), pb = await Promise.all(P.map((p) => p.evaluate(() => window.__oth.eventPays.length)))
  const sids = await Promise.all(P.map(sidOf))
  // ---- called
  if (mode === 'private') {
    if (kind === KINDS[0]) check(/host/.test(await call(B, kind)), 'a guest can\'t call one ("only the host…")')
    check((await call(A, kind)) === 'called', `the host calls ${NAME[kind]}`)
  } else {
    // (one the room called by itself meanwhile — its own clock: let it end)
    if (await ev(A)) { console.log('   (the room has one of its own on: waiting it out)'); for (const p of P) await noEvent(p, 300000) }
    if (kind === KINDS[0]) check(/public/.test(await call(A, kind)), 'nobody calls one by hand in a public session')
    check((await admin(kind === 'drop' ? { world: S.room, in: 1, drop: true } : { world: S.room, in: 1, kind, course: PIN[kind] })).ok, `the room calls ${NAME[kind]} by itself (brought forward)`)
  }
  check(await phaseAll(P, 'call', 15000), 'called: on every screen')
  for (const p of P) await p.evaluate(() => { const g = window.__gap; g.n = 0; g.over100 = 0; g.max = 0; g.big = [] })
  const es = await Promise.all(P.map(ev)), e = es[0]
  check(es.every((q) => q && q.id === e.id && q.kind === kind && q.course === e.course), `the same event on every screen (${kind} #${e?.course})`)
  const course = EV.courses[kind][e.course]
  const title = kind === 'drop' ? `Drop race · to ${course.to} · ${(course.len / 1000).toFixed(1)} km` : `${NAME[kind]} · ${course.name}`
  await Promise.all(P.map((p) => p.waitForFunction(() => document.querySelector('.oth-event:not(.oth-solo)')?.classList.contains('on'), { timeout: 1500, polling: 100 }).catch(() => {})))
  const cards = await Promise.all(P.map(card))
  check(cards.every((c) => c && c.title === title && (kind === 'drop' ? /Winner 300 ◆ — accept/.test(c.line) : /Drive into the ring to join/.test(c.line))), `the card everywhere: "${cards[1]?.title}" / "${cards[1]?.line}"`)
  console.log(`   ${course.name}${course.start ? ` — its start ${course.start.map(Math.round).join(', ')}` : ''}`)
  // ---- in
  if (kind === 'drop') {
    for (const p of P) { await p.bringToFront(); await p.keyboard.press('KeyY'); await sleep(400) }
    // (the server's entrants reach the host's screen on its next state — a beat after the third Y)
    check(await A.waitForFunction(() => window.__oth.events?.state?.entrants?.length === 3, { timeout: 6000, polling: 100 }).then(() => true, () => false), 'Y on each: all three accepted')
  } else {
    const spots = await lineUp(A, course.start)
    for (const [i, p] of P.entries()) await put(p, spots[i][0], spots[i][1], 500, spots[i][2])
    await sleep(1500)
    const en = (await ev(A))?.entrants ?? []
    check(en.length === 3, `all three in its ring (${en.length})`)
  }
  check(await phaseAll(P, 'count', 12000), 'everyone in: the count')
  await sleep(kind === 'drop' ? 4000 : 1500)
  const held = await Promise.all(P.map((p) => p.evaluate(() => window.__oth.car.held)))
  check(held.every(Boolean), `every car held through the count (${held})`)
  if (kind === 'drop') {
    const ents = (await ev(A)).entrants
    const at = await Promise.all(P.map((p) => p.evaluate(() => ({ x: window.__oth.car.pos.x, z: window.__oth.car.pos.z }))))
    const offs = at.map((q, i) => { const g = course.grid[ents.indexOf(sids[i])]; return g ? Math.hypot(q.x - g[0], q.z - g[1]) : 99 })
    check(offs.every((o) => o < 3), `each on their grid slot (${offs.map((o) => o.toFixed(1)).join(', ')} m off)`)
  }
  check(await phaseAll(P, 'run', 15000), 'GO on every screen')
  await sleep(400)
  check((await Promise.all(P.map((p) => p.evaluate(() => window.__oth.car.held)))).every((h) => !h) || kind === 'hide', 'the cars let go')

  // ---- played
  const exp = await BODY[kind](S, course, sids)
  // ---- the result
  const got = await Promise.all(P.map((p) => p.waitForFunction(() => window.__oth.events.lastResult, { timeout: exp.wait ?? 240000, polling: 250 }).then(() => true, () => false)))
  check(got.every(Boolean), 'the result on every screen')
  const rows = await A.evaluate(() => window.__oth.events.lastResult)
  const same = (await Promise.all(P.map((p) => p.evaluate(() => JSON.stringify(window.__oth.events.lastResult))))).every((r, _, a) => r === a[0])
  check(same, 'the same rows on every screen')
  const sidsNow = await Promise.all(P.map(sidOf))
  const row = (i) => rows?.find((r) => r.sid === sidsNow[i]) ?? rows?.find((r) => r.name === N[i])
  console.log(`   the result: ${rows?.map((r) => `${r.place || '–'} ${r.name} ${Math.round(r.score)} +${r.pay} ◆`).join(' · ')}`)
  const placesOk = exp.places.every((pl, i) => (pl === -1 ? true : (row(i)?.place ?? 0) === pl))
  check(placesOk, `the places: ${N.map((n, i) => `${n} ${row(i)?.place ?? '?'}`).join(', ')} (wanted ${exp.places.map((x, i) => `${N[i]} ${x}`).join(', ')})`)
  check(exp.pay.every((pay, i) => pay === -1 || row(i)?.pay === pay), `the pay: ${N.map((n, i) => `${n} +${row(i)?.pay}`).join(', ')} (wanted ${exp.pay.join(' / ')})`)
  if (exp.after) await exp.after(rows, row)
  const win = exp.places.indexOf(1) >= 0 ? exp.places.indexOf(1) : [0, 1, 2].find((i) => row(i)?.place === 1) ?? -1
  await sleep(1500)
  const after = await Promise.all(P.map(coins))
  // (a place found on the way pays the whole crew besides — its line on one screen can be overwritten by the next
  //  before the harness sees it: what's in the purse is at least the pay)
  const raw = after.map((c, i) => c - before[i])
  // (the event's pay in ONCE, exactly — whatever the crew found on the way besides: Main's eventPays, each pay as it came)
  const paid = await Promise.all(P.map((p, i) => p.evaluate((k) => window.__oth.eventPays.slice(k), pb[i])))
  check(paid.every((ps, i) => ps.length === 1 && ps[0] === row(i)?.pay && raw[i] >= ps[0]), `into their purses: the pay once each (${paid.map((ps, i) => `${N[i]} ${ps.join('+') || 'none'}`).join(', ')}; with what was found on the way: ${raw.map((d, i) => `+${d}`).join(' / ')})`)
  // (a drop race: GTA's "RACE WON!" first, the card 3.2 s on)
  await B.waitForFunction(() => document.querySelector('.oth-event-result')?.classList.contains('on'), { timeout: 6000, polling: 100 }).catch(() => {})
  const res = await B.evaluate(() => { const r = document.querySelector('.oth-event-result'); return r?.classList.contains('on') ? [...r.querySelectorAll('div')].map((d) => d.textContent).join(' | ') : '' })
  check(res.length > 0, `the result card: ${res}`)
  await B.bringToFront(); await sleep(300)
  await B.screenshot({ path: `${out}/${mode}_${kind}_result.png` })
  if (win >= 0 && !S.won[win].has(kind)) check(await sawToast(P[win], new RegExp(`the title ${TITLE[kind]}`), 10000), `${N[win]} is told: the title ${TITLE[kind]}`)
  for (let i = 0; i < 3; i++) { S.played[i]++; if (i === win) S.won[i].add(kind) }
  check((await Promise.all(P.map((p) => noEvent(p, 25000)))).every(Boolean), 'ten seconds on: nothing running, on every screen')
  await sleep(500)
  const holds = await Promise.all(P.map((p) => p.evaluate(() => window.__oth.car.held ? (window.__oth.carHolds?.() ?? ['?']) : [])))
  check(holds.every((h) => !h.length), `every car free${holds.some((h) => h.length) ? ' (held by: ' + holds.map((h) => h.join('+') || '-').join(' · ') + ')' : ''}`)
  const gaps = await Promise.all(P.map((p) => p.evaluate(() => ({ ...window.__gap }))))
  console.log(`   frames while it ran (three browsers on one machine): ${gaps.map((g, i) => `${N[i]} ${g.n} frames, ${g.over100} over 100 ms, the longest ${Math.round(g.max)} ms`).join(' · ')}`)
  for (const [i, g] of gaps.entries()) if (g.big.length) console.log(`     ${N[i]}'s frames over 0.7 s: ${g.big.join(' · ')}`)
}

// ================================================================================================ the events, played
const BODY = {
  // RACE: B the fastest — at the tower's foot, out, up the ladder: first; A second up; C three checkpoints, no further
  async race(S, course) {
    const [A, B, C] = S.P
    const pts = course.points, n = pts.length, tw = course.tower
    const drive = async (p, every, upTo = n - 1) => { for (let k = 0; k < upTo; k++) await put(p, pts[k][0], pts[k][1], every) }
    const climb = async (p) => {
      // (a checkpoint the teleports went by without its gate seeing the car — the race is the game's to judge: the
      //  car set down in that one again, as a driver who missed it turns back)
      for (let k = 0; k <= n; k++) { // (one gate missed and every later one is too: as many as the race has — 2026-12-22, four were not enough)
        const tg = await p.evaluate(() => { const o = window.__oth, e = o.events.state, t = e?.target; return t && !o.world.places.some((q) => Math.abs(q.x - t.x) < 1 && Math.abs(q.z - t.z) < 1) ? [t.x, t.z] : null })
        if (!tg) break
        console.log(`   (a checkpoint missed on the way — set down in it again: ${tg.map(Math.round).join(', ')})`)
        await put(p, tg[0], tg[1], 900)
      }
      await put(p, tw.x + 9, tw.z, 900)
      await p.bringToFront()
      // (out as a player gets out: the car stopped first — set down by the tower's foot it can still be rolling, and F
      //  refuses over 5 km/h ("Stop the car to get out") — then F again until it takes)
      for (let k = 0; k < 10 && !(await p.evaluate(() => window.__oth.onFoot)); k++) {
        await p.waitForFunction(() => window.__oth.car.speedKmh < 3, { timeout: 8000, polling: 100 }).catch(() => {})
        await p.evaluate(() => window.__oth.foot())
        await sleep(1500)
      }
      await p.waitForFunction(() => window.__oth.onFoot && window.__oth.hero.state === 'move', { timeout: 20000, polling: 100 })
      await p.evaluate(() => { const o = window.__oth, e = o.events.state, l = o.world.places.find((q) => Math.abs(q.x - e.target.x) < 1 && Math.abs(q.z - e.target.z) < 1), z = 2.65 + 0.3 + 0.45 + 0.5; o.hero.appear(l.x + z * Math.sin(l.rot), l.z + z * Math.cos(l.rot), l.rot) })
      await sleep(600)
      await p.evaluate(() => window.__oth.foot())
    }
    const racing = [drive(B, 900), drive(A, 1500), drive(C, 2600, 3)]
    await sleep(3500)
    // (the order the RACE has them in — each one's checkpoints as the server counts them: a teleport that went by a
    //  gate unseen leaves its driver a checkpoint short, so the order is the game's to say, not the bot's plan)
    const [names, rows] = await C.evaluate(() => [[...document.querySelectorAll('.oth-event-stand div')].map((d) => d.querySelector('u')?.textContent), window.__oth.events.stand.map((r) => ({ sid: r.sid, score: r.score }))])
    const sids = await Promise.all([A, B, C].map((p) => p.evaluate(() => window.__oth.coop.session.me.sid)))
    const sc = sids.map((sid) => rows.find((r) => r.sid === sid)?.score ?? 0), shown = names.map((n) => (n === 'You' ? 2 : S.N.indexOf(n)))
    const ordered = shown.length === 3 && shown.every((k, i) => k >= 0 && (i === 0 || sc[shown[i - 1]] >= sc[k]))
    check(ordered && shown.includes(2), `the standings on the third's screen, 3 s in, best first: ${names.join(', ')} (checkpoints ${S.N.map((n, i) => `${n} ${sc[i]}`).join(', ')})`)
    // (on a quick machine B is past the last checkpoint by now — the same card, its next line: as coopevent)
    const lineB = (await card(B))?.line ?? ''
    check(/Checkpoint \d of \d+ · \d+ m|To the tower's foot · \d+ m/.test(lineB), `the second's card: "${lineB}"`)
    await racing[0]; await climb(B)
    await racing[1]; await climb(A)
    await racing[2]
    return { places: [2, 1, 3], pay: [PAY.part + PAY.places[1], PAY.part + PAY.places[0], PAY.part] }
  },
  // HILL CLIMB: A halfway up, B to the summit (it ends there and then), C never leaves the start
  async climb(S, course) {
    const [A, B, C] = S.P
    const [px, pz] = course.peak, [sx, sz] = course.start
    const hop = async (p, f1, ms = 300) => { const L = Math.hypot(px - sx, pz - sz), n = Math.ceil(L * f1 / 40); for (let k = 1; k <= n; k++) { const t = (k / n) * f1; await put(p, sx + (px - sx) * t, sz + (pz - sz) * t, ms) } }
    await hop(A, 0.5)
    await sleep(2500)
    const line = (await card(A))?.line ?? ''
    check(/Get as high as you can · your best \+\d+ m/.test(line) && Number(/\+(\d+)/.exec(line)?.[1]) >= EV.kinds.climb.minGain, `halfway up, the first's card: "${line}"`)
    const bd = await board(C)
    console.log(`   the standings on the third's screen: ${bd}`)
    await hop(B, 1, 250)
    return { places: [2, 1, 0], pay: [PAY.part + PAY.places[1], PAY.part + PAY.places[0], PAY.part], wait: 30000 }
  },
  // KING: A and B on the top (contested: nobody's time); B off — A alone; C ON FOOT in the ring (doesn't count, doesn't
  // contest); B's connection drops and comes back (still in it); A off, B alone a while. 3 minutes: A, then B
  async king(S, course) {
    const [A, B, C] = S.P
    const [tx, tz] = course.top
    await put(A, tx, tz, 300); await put(B, tx + 6, tz, 3500)
    const both = [(await card(A))?.line, (await card(B))?.line]
    if (!check(both.every((l) => /you 0 s/.test(l ?? '')), `both on the top: nobody is king ("${both.join('" / "')}")`)) {
      // (why: B as B's own game has it, and as A sees B)
      const me = await B.evaluate(() => { const o = window.__oth, P = o.car.root.position; return { x: Math.round(P.x), z: Math.round(P.z), onFoot: o.onFoot, held: o.car.held, passenger: !!o.passenger, climb: !!o.climb, speed: +o.car.sim.speed.toFixed(1) } })
      const seen = await A.evaluate((n) => { const a = [...window.__oth.coop.remotes.avatars.values()].find((q) => q.r.name === n); return a ? { kind: a.kind, x: Math.round(a.pos.x), z: Math.round(a.pos.z) } : null }, S.N[1])
      console.log(`     the top ${Math.round(tx)}, ${Math.round(tz)} · B's own: ${JSON.stringify(me)} · as A sees B: ${JSON.stringify(seen)}`)
      console.log(`     B's last lines: ${(await B.evaluate(() => window.__toasts.slice(-8))).join(' | ')} · damage: ${JSON.stringify(await B.evaluate(() => { const d = window.__oth.car.damage; return d ? { dead: d.dead, wrecked: d.wrecked, whole: d.whole } : null }))}`)
    }
    await put(B, tx + 45, tz + 10, 8000)
    const a1 = await A.evaluate(() => window.__oth.events.stand?.find((r) => r.sid === window.__oth.coop.session.me.sid)?.score ?? 0)
    check(a1 >= 5, `A alone: her time runs (${a1.toFixed(1)} s)`)
    // C out of the car near the ring and in it on foot
    await put(C, tx - 25, tz, 1500)
    await C.bringToFront(); await C.evaluate(() => window.__oth.foot())
    await C.waitForFunction(() => window.__oth.onFoot && window.__oth.hero.state === 'move', { timeout: 20000, polling: 100 }).catch(() => {})
    await C.evaluate((x, z) => window.__oth.hero.appear(x, z, 0), tx - 4, tz)
    await sleep(4000)
    const a2 = await A.evaluate(() => window.__oth.events.stand?.find((r) => r.sid === window.__oth.coop.session.me.sid)?.score ?? 0)
    check(a2 > a1 + 2.5, `C on foot in the ring: A still king (${a1.toFixed(1)} → ${a2.toFixed(1)} s)`)
    await ensureCar(C)
    // B's connection drops — back with a new id: still in it
    const bl = await blip(B)
    await sleep(1000)
    const en = (await ev(A))?.entrants ?? []
    check(bl.after !== bl.before && en.includes(bl.after), `B's connection dropped and back (session ${bl.before} → ${bl.after}): still in it (entrants ${en.join(', ')})`)
    // A off, B alone
    await put(A, tx - 50, tz + 20, 300)
    await put(B, tx, tz, 6000)
    const b1 = await B.evaluate(() => window.__oth.events.stand?.find((r) => r.sid === window.__oth.coop.session.me.sid)?.score ?? 0)
    check(b1 >= 3, `B alone on the top after the reconnect: his time runs (${b1.toFixed(1)} s)`)
    await put(B, tx + 50, tz - 20, 300)
    check(/Hold the ring alone/.test((await card(C))?.line ?? ''), `C's card: "${(await card(C))?.line}"`)
    return { places: [1, 2, 0], pay: [PAY.part + PAY.places[0], PAY.part + PAY.places[1], PAY.part], wait: 220000 }
  },
  // HIDE & SEEK: the hider off down the road; the seekers held, the hider off their maps. PRIVATE: found — a seeker
  // comes within 8 m (the tagger first, the hider second). PUBLIC: the hider's connection drops mid-way and comes back
  // — still the hider —, and isn't found in the 3 minutes: the hider wins alone
  async hide(S, course) {
    const P = S.P
    const st = await ev(P[0]), sidsNow = await Promise.all(P.map(sidOf)), hi = sidsNow.indexOf(st.hider)
    check(hi >= 0, `${S.N[hi]} hides`)
    const H = P[hi], seek = P.filter((_, i) => i !== hi), si = [0, 1, 2].filter((i) => i !== hi)
    check(/Hide! They come in/.test((await card(H))?.line ?? ''), `the hider's card: "${(await card(H))?.line}"`)
    check(new RegExp(`${S.N[hi]} is hiding · you go in`).test((await card(seek[0]))?.line ?? ''), `a seeker's: "${(await card(seek[0]))?.line}"`)
    check((await Promise.all(seek.map((p) => p.evaluate(() => window.__oth.car.held)))).every(Boolean) && !(await H.evaluate(() => window.__oth.car.held)), 'the seekers held, the hider free')
    const spot = await roadAway(H, course.start, 160, 260)
    await put(H, spot[0], spot[1], 2000)
    const seen = await seek[0].evaluate((name) => { const o = window.__oth, a = [...o.coop.remotes.avatars.values()].find((q) => q.r.name === name); return { onMap: o.coop.remotes.list.some((q) => q.name === name), tag: a ? a.tag.style.display !== 'none' : null } }, S.N[hi])
    check(!seen.onMap && seen.tag === false, `off the seekers' map, no name tag (${JSON.stringify(seen)})`)
    check((await H.evaluate(() => window.__oth.coop.remotes.list.length)) === 2, 'the hider still sees both seekers')
    await seek[0].waitForFunction(() => { const c = document.querySelector('.oth-event:not(.oth-solo) span'); return c && /Find /.test(c.textContent) }, { timeout: 60000, polling: 250 }).catch(() => {})
    check(/Find /.test((await card(seek[0]))?.line ?? ''), `the head start over: "${(await card(seek[0]))?.line}"`)
    check(!(await seek[0].evaluate(() => window.__oth.car.held)), 'the seekers let go')
    if (S.mode === 'private') {
      // close, not yet: the name shows within 30 m
      await put(seek[0], spot[0] + 20, spot[1] + 6, 1500, Math.atan2(20, 6)) // (facing the hider: a tag is drawn only on screen)
      const tag = await seek[0].evaluate((name) => { const a = [...window.__oth.coop.remotes.avatars.values()].find((q) => q.r.name === name); return a ? a.tag.style.display !== 'none' : null }, S.N[hi])
      check(tag === true, 'a seeker within 30 m: the name tag shows')
      await put(seek[0], spot[0] + 5, spot[1] + 2, 300)
      const places = [0, 0, 0]; places[si[0]] = 1; places[hi] = 2; places[si[1]] = 0
      const pay = [PAY.part, PAY.part, PAY.part]; pay[si[0]] += PAY.places[0]; pay[hi] += PAY.places[1]
      return { places, pay, wait: 20000 }
    }
    // (public) the hider's connection drops, and comes back
    const bl = await blip(H)
    await sleep(1500)
    const e2 = await ev(seek[0])
    check(e2?.phase === 'run' && e2.hider === bl.after, `the hider's connection dropped and back (session ${bl.before} → ${bl.after}): the game goes on, they're still the hider`)
    const seen2 = await seek[0].evaluate((name) => window.__oth.coop.remotes.list.some((q) => q.name === name), S.N[hi])
    check(!seen2, 'and still off the seekers\' map')
    const places = [0, 0, 0]; places[hi] = 1
    const pay = [PAY.part, PAY.part, PAY.part]; pay[hi] += PAY.places[0]
    return { places, pay, wait: 240000 }
  },
  // CONVOY: A and B together all the way; C a little behind, alone a while; all in within 20 s: the convoy whole
  async convoy(S, course) {
    const [A, B, C] = S.P
    const way = [course.start, ...course.points], cum = [0]
    for (let i = 1; i < way.length; i++) cum.push(cum[i - 1] + Math.hypot(way[i][0] - way[i - 1][0], way[i][1] - way[i - 1][1]))
    const at = (d) => { d = Math.max(0, Math.min(cum[cum.length - 1], d)); let i = 1; while (i < cum.length - 1 && cum[i] < d) i++; const t = (d - cum[i - 1]) / Math.max(1e-6, cum[i] - cum[i - 1]); return [way[i - 1][0] + (way[i][0] - way[i - 1][0]) * t, way[i - 1][1] + (way[i][1] - way[i - 1][1]) * t] }
    const side = (q, dd, o) => { const a = at(dd - 4), b = at(dd + 4), dx = b[0] - a[0], dz = b[1] - a[1], n = Math.hypot(dx, dz) || 1; return [q[0] - (dz / n) * o, q[1] + (dx / n) * o] }
    const len = cum[cum.length - 1], STEP = 12, LAG = 8
    let mid = null
    for (let s = 0; s * STEP <= len + LAG * STEP; s++) {
      const d = s * STEP
      const k = side(at(d), d, 0), l = side(at(d - 10), d - 10, 5), m = side(at(d - LAG * STEP), d - LAG * STEP, -5)
      await Promise.all([put(A, k[0], k[1], 0), put(B, l[0], l[1], 0), put(C, m[0], m[1], 0)])
      await sleep(400)
      if (!mid && d > len / 2) mid = { a: (await card(A))?.line ?? '', c: (await card(C))?.line ?? '' }
    }
    // (where each stands at the end: its card's line — a waypoint never counted shows here)
    console.log(`   at the end: ${(await Promise.all(S.P.map(async (p) => `"${(await card(p))?.line ?? '—'}"`))).join(' · ')}`)
    // (one short of the end: where its game has it, and why — on foot, its car's state, the waypoint it waits for)
    for (const [i, p] of S.P.slice(0, 2).entries()) {
      const why = await p.evaluate(() => { const o = window.__oth, c = o.car.pos, t = o.events.state?.target, d = o.car.damage; return { line: document.querySelector('.oth-event:not(.oth-solo) span')?.textContent, car: [Math.round(c.x), Math.round(c.z)], onFoot: o.onFoot, hero: o.onFoot ? [Math.round(o.hero.pos.x), Math.round(o.hero.pos.z)] : null, target: t ? [Math.round(t.x), Math.round(t.z)] : null, dmg: d ? { whole: d.whole, dead: d.dead, wrecked: d.wrecked } : null, passenger: !!o.passenger } })
      if (/alone|Waypoint/.test(why.line ?? '')) console.log(`   (${S.N[i]} not there: ${JSON.stringify(why)})`)
    }
    check(/with the convoy/.test(mid?.a ?? ''), `halfway, A beside B: "${mid?.a}"`)
    check(/alone — close up/.test(mid?.c ?? ''), `C, ${LAG * STEP} m behind: "${mid?.c}"`)
    const w = EV.kinds.convoy.wholePay
    // (A and B: the same seconds together — either may be first)
    return { places: [-1, -1, 3], pay: [-1, -1, PAY.part + w], wait: 90000, after: async (rows, row) => {
      const ab = [row(0), row(1)].sort((x, y) => x.place - y.place)
      check(ab[0].place === 1 && ab[1].place === 2 && ab[0].pay === PAY.part + PAY.places[0] + w && ab[1].pay === PAY.part + PAY.places[1] + w, `A and B first and second, the convoy whole (+${ab[0].pay} / +${ab[1].pay})`)
    } }
  },
  // DROP RACE: through the boxes — B first, A second, C third (a finisher's 25)
  async drop(S, course) {
    const [A, B, C] = S.P
    const bx = course.boxes, n = bx.length
    const by = (b, k, s) => [b[0] + b[2] * k - b[3] * s, b[1] + b[3] * k + b[2] * s]
    const headOf = (b) => Math.atan2(-b[2], -b[3])
    const through = async (p, k) => { await put(p, ...by(bx[k], -8, 3), 400, headOf(bx[k])); await put(p, ...by(bx[k], 8, 3), 400, headOf(bx[k])) }
    for (let k = 0; k < 2; k++) await through(B, k)
    const ln = (await card(B))?.line ?? ''
    check(/Box 3 \/ \d+/.test(ln), `through two boxes: "${ln}"`)
    for (let k = 2; k < n; k++) await through(B, k)
    for (let k = 0; k < n; k++) await through(A, k)
    for (let k = 0; k < n; k++) await through(C, k)
    return { places: [2, 1, 3], pay: [DP.pay[1], DP.pay[0], DP.finishPay], wait: 90000 }
  },
}

// ================================================================================================ a session
async function session(mode) {
  where = mode
  console.log(`\n================ ${mode.toUpperCase()} SESSION ================`)
  const names = mode === 'private' ? ['Asha', 'Ravi', 'Meera'] : ['Pia', 'Quinn', 'Rey']
  const accts = await Promise.all(names.map(mk))
  let room = ''
  if (mode === 'private') {
    const W = await api('POST', '/v1/worlds', { name: 'Event night', visibility: 'invite' }, accts[0].token)
    for (const a of accts.slice(1)) await api('POST', '/v1/worlds/join', { code: W.code }, a.token)
    room = W.id
  } else {
    for (const a of accts) room = (await api('POST', '/v1/sessions/public', {}, a.token)).id
  }
  const P = []
  for (const [i, a] of accts.entries()) P.push(await direct(await launch(), a, room, names[i]))
  for (const p of P) await up(p)
  await sleep(4000)
  check((await Promise.all(P.map((p) => p.evaluate(() => window.__oth.coop.remotes.list.length)))).every((n) => n === 2), `${mode}: all three in one room`)
  if (mode === 'public') {
    // (the outland: everyone there first — its courses)
    for (const [i, p] of P.entries()) await put(p, PUB_AT[0] + i * 9, PUB_AT[1], 300)
    await sleep(3000)
  }
  const S = { mode, P, N: names, room, accts, played: [0, 0, 0], won: [new Set(), new Set(), new Set()] }
  for (const kind of KINDS) {
    try {
      await play(S, kind)
    } catch (e) {
      check(false, `${kind} threw: ${e.message.slice(0, 300)}`)
      for (const p of P) await noEvent(p, 240000)
    }
  }
  // WHAT IT EARNED: the account's record
  for (const [i, a] of accts.entries()) {
    const f = await api('GET', '/v1/me/rewards', undefined, a.token)
    const titles = [...S.won[i]].map((k) => EV.rewards.titles.find((t) => t.need.won === k)?.id)
    check(f.played === S.played[i] && f.wins === S.won[i].size && titles.every((t) => f.unlocked.includes(t)) && (S.played[i] < 5 || f.unlocked.includes('rack')) && (S.played[i] < 3 || f.unlocked.includes('p_ranger')), `${names[i]}'s record: played ${f.played}, won ${f.wins}, unlocked ${f.unlocked.join(', ')}`)
  }
  for (const p of P) await p.browser().close()
}

for (const m of SESSIONS) await session(m)
where = 'all'
check(errs.length === 0, `no page errors${errs.length ? `: ${[...new Set(errs)].join(' | ').slice(0, 400)}` : ''}`)
console.log(`\n${ok ? 'EVERY EVENT: ALL GOOD' : `FAILED (${fails.length}):\n  ${fails.join('\n  ')}`}`)
for (const b of browsers) await b.close().catch(() => {})
server.kill('SIGINT')
process.exit(ok ? 0 : 1)
