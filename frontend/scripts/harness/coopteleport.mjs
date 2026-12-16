// coopteleport.mjs [outDir] — EVERY TELEPORT BY THE ONE SEARCH (2026-12-16 — the user: "when each accepts then must
// teleport to that place, but with our algorithm to not collapse / collide / overlap; also all teleports should work
// like that"): four players far apart, two of them on foot — ALL FOUR TELEPORT TO ONE TOWER AT ONCE; then the host
// calls a race and ALL FOUR ACCEPT AT ONCE: each set down in the start ring (in it: entered). Each time: no two cars
// within 1 m box to box, none in a rock / tree / water / the tower, all on their wheels and still, everyone at their
// own wheel. Needs the server (cargo run --release) and the dev server.   env: PORT (5200)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const dir = process.argv[2] || 'vg/coopteleport'
fs.mkdirSync(dir, { recursive: true })
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const BASE = `http://localhost:${process.env.PORT || 5200}`
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (c, w, d = '') => { console.log(`${c ? 'PASS' : 'FAIL'}  ${w}${d !== '' ? `  (${d})` : ''}`); if (!c) ok = false; return c }
const api = async (method, path, body, token) => { const r = await fetch(BASE + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined }); const j = await r.json().catch(() => null); if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${JSON.stringify(j)}`); return j }
const browsers = [], errs = []
const N = ['Asha', 'Ravi', 'Meera', 'Kiran']
const direct = async (acct, id, who) => {
  const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 240000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--window-size=960,540', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], defaultViewport: { width: 960, height: 540 } })
  browsers.push(b)
  const p = await b.newPage()
  p.on('pageerror', (e) => { if (!/AudioContext/.test(e.message)) errs.push(`[${who}] ${e.message}`) })
  await p.evaluateOnNewDocument((a) => localStorage.setItem('overhill.player.v1', JSON.stringify(a)), acct)
  await p.goto(`${BASE}/?coop=${id}&tier=low&save=0&hour=14&sound=0&tips=0&tour=0&solorace=0`, { waitUntil: 'load' })
  await p.waitForFunction(() => window.__oth?.ready && window.__oth.coop && !window.__oth.coop.session.closed, { timeout: 240000, polling: 500 })
  await p.evaluate(() => window.__oth.setEvents?.(true))
  return p
}
/** each one's car as their own game has it: where, its box, upright, speed, on foot / a passenger */
const carOf = (p) => p.evaluate(() => {
  const o = window.__oth, c = o.car, q = c.root.quaternion, up = 1 - 2 * (q.x * q.x + q.z * q.z)
  return { x: c.pos.x, z: c.pos.z, h: c.sim.heading, hx: c.half.x, hz: c.half.z, up, kmh: Math.abs(c.speedKmh ?? 0), foot: o.onFoot, pas: o.passenger?.phase ?? null, wet: o.world.map.waterAt(c.pos.x, c.pos.z) !== null }
})
/** box to box (the game's footGap — boxes' own axes) */
const gap = (a, b) => {
  const dx = b.x - a.x, dz = b.z - a.z
  const proj = (f, ux, uz) => Math.abs(ux * Math.cos(f.h) - uz * Math.sin(f.h)) * f.hx + Math.abs(ux * Math.sin(f.h) + uz * Math.cos(f.h)) * f.hz
  let best = -Infinity
  for (const f of [a, b]) for (const [ux, uz] of [[Math.cos(f.h), -Math.sin(f.h)], [-Math.sin(f.h), -Math.cos(f.h)]]) best = Math.max(best, Math.abs(dx * ux + dz * uz) - proj(a, ux, uz) - proj(b, ux, uz))
  return best
}
const apart = async (P, what) => {
  const cs = await Promise.all(P.map(carOf))
  let least = Infinity, pair = ''
  for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) { const g = gap(cs[i], cs[j]); if (g < least) { least = g; pair = `${N[i]}–${N[j]}` } }
  check(least >= 1, `${what}: every two cars ≥ 1 m apart, box to box`, `least ${least.toFixed(1)} m, ${pair}`)
  check(cs.every((c) => c.up > 0.9), `${what}: all on their wheels`, cs.map((c) => c.up.toFixed(2)).join(' '))
  check(cs.every((c) => c.kmh < 4), `${what}: all standing still (nothing thrown)`, cs.map((c) => c.kmh.toFixed(1)).join(' '))
  check(cs.every((c) => !c.wet), `${what}: none in water`)
  check(cs.every((c) => !c.foot && !c.pas), `${what}: everyone at their own wheel`)
  return cs
}
const solidAt = (p) => p.evaluate(() => { const o = window.__oth, c = o.car; return !o.columnFree(c.pos.x, c.pos.z, c.sim.heading, c.half.x - 0.15, c.half.z - 0.15) })
try {
  const acc = await Promise.all(N.map((name) => api('POST', '/v1/players', { name })))
  const W = await api('POST', '/v1/worlds', { name: 'Teleports', visibility: 'invite' }, acc[0].token)
  for (const a of acc.slice(1)) await api('POST', '/v1/worlds/join', { code: W.code }, a.token)
  const P = []
  for (let i = 0; i < 4; i++) { P.push(await direct(acc[i], W.id, N[i])); await sleep(1200) }
  await sleep(6000)
  const [A, R, M, K] = P
  /** spread out (each 300–900 m off, on a free place) — Ravi and Meera then out of their cars, on foot */
  const far = [[0, 0], [600, 200], [-500, 500], [300, -700]]
  const scatter = async (sx) => {
    for (let i = 1; i < 4; i++) await P[i].evaluate((dx, dz) => { const o = window.__oth, c = o.car.pos, s = o.freeSpot(c.x + dx, c.z + dz, 0, o.coop.session.bay, [], 0, 250); if (s) { o.car.physics.follow(s.x, s.z); o.car.placeAt(s.x, s.z, s.heading) } }, sx * far[i][0], far[i][1])
    await sleep(3000)
    for (const p of [R, M]) { await p.waitForFunction(() => Math.abs(window.__oth.car.speedKmh ?? 0) < 3, { timeout: 8000, polling: 100 }).catch(() => {}); await p.evaluate(() => window.__oth.foot()) }
    await Promise.all([R, M].map((p) => p.waitForFunction(() => window.__oth.onFoot && !window.__oth.cut, { timeout: 20000, polling: 200 }).catch(() => {})))
    await sleep(1000)
    console.log(`  Ravi, Meera on foot: ${(await Promise.all([R, M].map((p) => p.evaluate(() => window.__oth.onFoot)))).join(' / ')}`)
  }
  // ---------------------------------------------------------------- 1. all four to one tower at once
  await scatter(1)
  const tw = await A.evaluate(() => { const o = window.__oth, c = o.car.pos; let best = null, bd = Infinity; for (let i = 0; i < o.regions.list.length; i++) { const t = o.world.places.find((q) => q.id === o.regions.list[i].tower); if (!t) continue; const d = Math.hypot(t.x - c.x, t.z - c.z); if (d > 900 && d < bd) { bd = d; best = i } } return best })
  console.log('  before:', JSON.stringify(await Promise.all(P.map((p) => p.evaluate(() => { const o = window.__oth; return { foot: o.onFoot, cut: !!o.cut, climb: !!o.climb, pas: !!o.passenger, garage: !!o.garage, sim: !!o.car.sim, model: !!o.car.model, chute: !!o.chute, flying: !!o.plane?.flying } })))))
  const res = await Promise.all(P.map((p) => p.evaluate((i) => { const o = window.__oth; o.unlockRegion(i); const t = o.world.places.find((q) => q.id === o.regions.list[i].tower); return o.teleportTower(t) ?? 'teleported' }, tw)))
  check(res.every((r) => r === 'teleported'), 'all four (two on foot) teleported to one tower at once', res.join(' / '))
  await sleep(6000)
  const t = await A.evaluate((i) => { const o = window.__oth, t = o.world.places.find((q) => q.id === o.regions.list[i].tower); return { x: t.x, z: t.z, name: t.name } }, tw)
  const cs3 = await apart(P, `the tower (${t.name})`)
  check(cs3.every((c) => Math.hypot(c.x - t.x, c.z - t.z) < 110), 'all by the tower (the search reaches 105 m from its ladder side)', cs3.map((c) => Math.round(Math.hypot(c.x - t.x, c.z - t.z))).join(' / '))
  check((await Promise.all(P.map(solidAt))).every((s) => !s), 'none in the tower, a rock or a trunk')
  await A.screenshot({ path: `${dir}/1-tower.png` })
  // ---------------------------------------------------------------- 2. a race: all four accept at once
  await scatter(-1)
  const called = await A.evaluate(() => window.__oth.coop.session.callEvent('race').then(() => 'called', (e) => e.message))
  check(called === 'called', 'Asha (host) calls a race', called)
  const offered = await Promise.all(P.map((p) => p.waitForFunction(() => window.__oth.events?.offering, { timeout: 15000, polling: 100 }).then(() => true, () => false)))
  check(offered.every(Boolean), 'the offer on all four screens')
  const st = await A.evaluate(() => window.__oth.events.state.target)
  const before = await Promise.all(P.map(carOf))
  console.log(`  the start (${Math.round(st.x)}, ${Math.round(st.z)}) r ${st.r}; the four ${before.map((c) => Math.round(Math.hypot(c.x - st.x, c.z - st.z))).join(' / ')} m from it`)
  await Promise.all(P.map((p) => p.evaluate(() => window.__oth.events.accept())))
  await sleep(6000)
  const cs = await apart(P, 'the race')
  const dists = cs.map((c) => Math.hypot(c.x - st.x, c.z - st.z))
  check(dists.every((d) => d <= st.r + 6), 'all four set down in the start ring or at its edge, where the server takes them in (two from on foot)', dists.map((d) => d.toFixed(1)).join(' / '))
  check((await Promise.all(P.map(solidAt))).every((s) => !s), 'none in a rock, a wall or a trunk')
  const en = await A.waitForFunction(() => window.__oth.events.state?.entrants?.length === 4, { timeout: 10000, polling: 200 }).then(() => true, () => false)
  check(en, 'all four entered (by standing in the ring)', JSON.stringify(await A.evaluate(() => window.__oth.events.state?.entrants)))
  await A.screenshot({ path: `${dir}/2-race-start.png` })
} catch (e) { console.log('ERROR', e.stack); ok = false }
check(!errs.length, 'no page errors', errs.slice(0, 3).join(' | '))
for (const b of browsers) await b.close().catch(() => {})
console.log(ok ? 'ALL PASS' : 'SOME FAILED')
process.exit(ok ? 0 : 1)
