// coopways.mjs [out.json] — THE WHOLE MAP TRAVELLED IN CO-OP (2026-12-05, the user: "travel all the map in co-op and solo
// to find fps drops and fix all"): a room of FOUR (MAX_ROOM), each player in a browser of their own, all in one invite
// session; every valley track and outland road shared out between them round-robin and driven AT ONCE (each car carried
// along its way at SPEED m/s, as waytour.mjs does solo) — so each page draws the other three somewhere on the map,
// coming and going, while it streams its own ground. Every frame's time kept on every page; a frame over LONG ms is a
// DROP, with where it was. Checks: the session never closed, no page errors, every page still seeing the other three
// (Remotes.occupied) at the end, and the drops — per player, per way, the worst places.
// (Four browsers share one machine's CPU and GPU: the frame times are a guide to WHERE a drop is, not a phone's number —
//  waytour.mjs measures that, one page on a phone's CPU.)
//   node scripts/harness/coopways.mjs out.json    env: PORT (5200), BASE, SET (all | tracks | roads), SPEED (30),
//   LONG (100), MAXWAYS (the ways driven, 0 = all), TIER (low)
// Needs the server (cd backend && cargo run) and the dev server.
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const file = process.argv[2] ?? 'coopways.json'
const BASE = process.env.BASE ?? `http://localhost:${process.env.PORT || 5200}`
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const SET = process.env.SET || 'all', SPEED = Number(process.env.SPEED || 30), LONG = Number(process.env.LONG || 100), MAXWAYS = Number(process.env.MAXWAYS || 0)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (c, what) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${what}`); if (!c) ok = false; return c }
const api = async (method, path, body, token) => {
  const r = await fetch(BASE + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined })
  return { s: r.status, j: await r.json().catch(() => null) }
}
const errs = [], browsers = []
const open = async (acct, id, who) => {
  const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 3600000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--window-size=800,450', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'], defaultViewport: { width: 800, height: 450 } })
  browsers.push(b)
  const p = await b.newPage()
  p.on('pageerror', (e) => { if (/AudioContext/.test(e.message)) return; errs.push(`${who}: ${e.message}`); console.log(`[${who} pageerror]`, e.message.slice(0, 200)) })
  await p.evaluateOnNewDocument((a) => localStorage.setItem('overhill.player.v1', JSON.stringify(a)), acct)
  await p.goto(`${BASE}/?coop=${id}&tier=${process.env.TIER || 'low'}&tips=0&tour=0&sound=0&save=0&time=0&hour=12&weather=clear`, { waitUntil: 'load' })
  await p.waitForFunction(() => window.__oth?.ready && window.__oth.coop && !window.__oth.coop.session.closed, { timeout: 600000, polling: 1000 })
  return p
}

const names = ['Asha', 'Ravi', 'Meera', 'Kabir']
const accts = []
for (const n of names) accts.push((await api('POST', '/v1/players', { name: n })).j)
const W = (await api('POST', '/v1/worlds', { name: 'Ways test', visibility: 'invite' }, accts[0].token)).j
for (const a of accts.slice(1)) await api('POST', '/v1/worlds/join', { code: W.code }, a.token)
const P = []
for (let i = 0; i < 4; i++) P.push(await open(accts[i], W.id, names[i]))   // (one by one: four loads at once starve each other)
console.log('(all four in — the outland placed on each)')
await Promise.all(P.map((p) => p.waitForFunction(() => window.__oth.outlandPlaced !== false, { timeout: 1800000, polling: 2000 })))
await sleep(5000)
const seen0 = await Promise.all(P.map((p) => p.evaluate(() => window.__oth.coop.remotes.occupied().filter((q) => q.hx !== undefined).length)))
check(seen0.every((n) => n === 3), `four in one room: each page draws the other three (${seen0.join(', ')})`)

let ways = await P[0].evaluate((SET) => {
  const m = window.__oth.world.map.meta
  const sets = { tracks: m.trails.lines.map((l, i) => ({ id: `track ${i}`, l })), roads: (m.outland?.trails?.lines ?? []).map((l, i) => ({ id: `road ${i}`, l })) }
  return (SET === 'all' ? [...sets.tracks, ...sets.roads] : sets[SET]).filter((w) => w.l.length > 10)
}, SET)
if (MAXWAYS) ways = ways.slice(0, MAXWAYS)
const share = names.map((_, k) => ways.filter((_, i) => i % 4 === k))
console.log(`${ways.length} ways (${SET}) shared four ways, ${SPEED} m/s, drops over ${LONG} ms`)

// each player drives their share, all four at once; every frame's time and place kept in the page
const t0 = Date.now()
const runs = await Promise.all(P.map((p, k) => p.evaluate(async (WS, speed, LONG) => {
  const o = window.__oth, out = { frames: 0, km: 0, drops: [], ways: [] }
  for (const w of WS) {
    const L = w.l, pts = []
    for (let i = 1; i < L.length; i++) { const [ax, az] = L[i - 1], [bx, bz] = L[i], d = Math.hypot(bx - ax, bz - az); for (let s = 0; s < d; s += 1) pts.push([ax + (bx - ax) * (s / d), az + (bz - az) * (s / d)]) }
    if (pts.length < 40) continue
    const at = (d) => pts[Math.min(pts.length - 1, Math.max(0, Math.floor(d)))], head = (d) => { const a = at(d), q = at(d + 8); return Math.atan2(-(q[0] - a[0]), -(q[1] - a[1])) }
    o.car.placeAt(pts[0][0], pts[0][1], head(0))
    await new Promise((r) => setTimeout(r, 2500))
    const T = ((pts.length - 10) / speed) * 1000, t0 = performance.now(), dts = []
    let last = 0, n = 0
    await new Promise((res) => { const f = () => { const now = performance.now(), d = ((now - t0) / 1000) * speed, q = at(d); if (last) { const dt = now - last; dts.push(dt); if (dt >= LONG && now - t0 > 1000) out.drops.push([Math.round(dt), w.id, Math.round(q[0]), Math.round(q[1])]) } last = now; n++; o.car.placeAt(q[0], q[1], head(d)); if (now - t0 < T) requestAnimationFrame(f); else res() }; requestAnimationFrame(f) })
    dts.sort((a, b) => a - b)
    out.frames += n; out.km += pts.length / 1000
    out.ways.push([w.id, +(pts.length / 1000).toFixed(2), +dts[dts.length >> 1].toFixed(1), +dts[Math.floor(dts.length * 0.95)].toFixed(1), Math.round(dts.at(-1))])
  }
  return out
}, share[k], SPEED, LONG)))
console.log(`(driven in ${((Date.now() - t0) / 60000).toFixed(1)} min)`)

for (const [k, r] of runs.entries()) {
  const p50 = r.ways.map((w) => w[2]).sort((a, b) => a - b)
  console.log(`${names[k].padEnd(6)} ${r.ways.length} ways, ${r.km.toFixed(1)} km, ${r.frames} frames, median way p50 ${p50[p50.length >> 1]} ms, ${r.drops.length} drops over ${LONG} ms`)
}
const all = runs.flatMap((r, k) => r.drops.map((d) => [names[k], ...d])).sort((a, b) => b[1] - a[1])
console.log('the worst drops (who, ms, way, x, z):'); for (const d of all.slice(0, 25)) console.log('  ' + d.join('  '))
const closed = await Promise.all(P.map((p) => p.evaluate(() => window.__oth.coop.session.closed)))
check(closed.every((c) => !c), `the session never closed (${closed.join(', ')})`)
await sleep(4000)
const seen = await Promise.all(P.map((p) => p.evaluate(() => window.__oth.coop.remotes.occupied().filter((q) => q.hx !== undefined).length)))
check(seen.every((n) => n === 3), `after the whole map, each page still draws the other three (${seen.join(', ')})`)
const frames = runs.reduce((a, r) => a + r.frames, 0)
check(all.length / frames < 0.002, `drops over ${LONG} ms: ${all.length} of ${frames} frames (${((100 * all.length) / frames).toFixed(3)} %; under 0.2 % — four browsers on one machine)`)
check(errs.length === 0, `no page errors (${errs.slice(0, 3).join(' | ')})`)
fs.writeFileSync(file, JSON.stringify({ runs, worst: all.slice(0, 200) }, null, 1))
for (const b of browsers) await b.close()
console.log(ok ? 'ALL PASS' : 'SOME FAILED')
process.exit(ok ? 0 : 1)
