// coophill.mjs [outDir] — THE ISLAND'S HILL, THE CO-OP HILL POINT (2026-12-04, the user: "make it like a hill with a
// co-op hill point" — src/oth/isle.ts, proto/events.json "Island Lookout", docs/EVENTS.md `rules.here`):
//   1 a room of three loads in at the start's bays; the host calls KING OF THE HILL: the course is Island Lookout on
//     every screen (a course whose start is within 200 m of the room is the one played), its start ring by the bridge
//   2 all three into the start ring: it runs; the mark moves to the hill's top (the 12 m ring)
//   3 on the top: Asha alone — king, her time runs; Ravi up beside her — contested, nobody's runs; Ravi off — hers again
//   4 the end (3 minutes): Asha first, paid
// Needs the server (cd backend && cargo run) and the dev server.   env: BASE (http://localhost:5200)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const out = process.argv[2] ?? 'coophill'
fs.mkdirSync(out, { recursive: true })
const BASE = process.env.BASE ?? `http://localhost:${process.env.PORT || 5200}`
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const EV = JSON.parse(fs.readFileSync(new URL('../../../proto/events.json', import.meta.url), 'utf8'))
const HILL = EV.courses.king.findIndex((k) => k.name === 'Island Lookout'), K = EV.courses.king[HILL]
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (c, what) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${what}`); if (!c) ok = false; return c }
const api = async (method, path, body, token) => {
  const r = await fetch(BASE + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined })
  return { s: r.status, j: await r.json().catch(() => null) }
}
const errs = [], browsers = []
const open = async (acct, id, who) => {
  const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 240000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--window-size=640,360', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], defaultViewport: { width: 640, height: 360 } })
  browsers.push(b)
  const p = await b.newPage()
  p.on('pageerror', (e) => { if (/AudioContext/.test(e.message)) return; errs.push(`${who}: ${e.message}`); console.log(`[${who} pageerror]`, e.message) })
  await p.evaluateOnNewDocument((a) => localStorage.setItem('overhill.player.v1', JSON.stringify(a)), acct)
  await p.goto(`${BASE}/?coop=${id}&tier=low&tips=0&tour=0&sound=0&save=0`, { waitUntil: 'load' })
  await p.waitForFunction(() => window.__oth?.ready && window.__oth.coop && !window.__oth.coop.session.closed, { timeout: 300000, polling: 500 })
  return p
}
const ev = (p) => p.evaluate(() => { const s = window.__oth.events?.state; return s ? { kind: s.kind, phase: s.phase, course: s.course, entrants: s.entrants, target: s.target } : null })
const card = (p) => p.evaluate(() => { const c = document.querySelector('.oth-event:not(.oth-solo)'); return c?.classList.contains('on') ? { title: `${c.querySelector('b').textContent} · ${c.querySelector('small').textContent}`, line: c.querySelector('span').textContent } : null })
const phase = (p, want, ms = 30000) => p.waitForFunction((want) => window.__oth.events?.state?.phase === want, { timeout: ms, polling: 100 }, want).then(() => true, () => false)
const put = async (p, x, z, ms = 350) => { await p.evaluate((x, z) => window.__oth.car.placeAt(x, z, 0), x, z); await sleep(ms) }
const secs = async (p) => Number(((await card(p))?.line ?? '').match(/you (\d+) s/)?.[1] ?? NaN)

check(HILL >= 0, `the island's hill is a king course: ${JSON.stringify(K)}`)
const names = ['Asha', 'Ravi', 'Meera']
const accts = []
for (const n of names) accts.push((await api('POST', '/v1/players', { name: n })).j)
const W = (await api('POST', '/v1/worlds', { name: 'Hill test', visibility: 'invite' }, accts[0].token)).j
for (const a of accts.slice(1)) await api('POST', '/v1/worlds/join', { code: W.code }, a.token)

console.log('\n— 1 · called from the bays —')
const [A, B, C] = await Promise.all(accts.map((a, i) => open(a, W.id, names[i])))
await sleep(4000)
// (2026-12-11: a room no longer starts at the bays — a new game is set down on the ridge's knoll since 2026-12-09, and
//  co-op's newcomers by their host —: the three DRIVE DOWN to the bays first, as players would; start.ts's frame)
{
  const CAR = { x: -438.3, z: -1261.8, h: -1.919 }, F = [-Math.sin(CAR.h), -Math.cos(CAR.h)], R = [-F[1], F[0]]
  const bay = (ahead) => [CAR.x + F[0] * ahead + R[0] * 8, CAR.z + F[1] * ahead + R[1] * 8]
  for (const [p, k] of [[A, 36], [B, 40.5], [C, 31.5]]) { const [x, z] = bay(k); await put(p, x, z) }
  await sleep(2500)
}
const at = await A.evaluate(() => ({ x: window.__oth.car.pos.x, z: window.__oth.car.pos.z }))
check(Math.hypot(at.x - K.start[0], at.z - K.start[1]) < 200, `the room at the bays: ${Math.hypot(at.x - K.start[0], at.z - K.start[1]).toFixed(0)} m from the hill's start`)
check((await A.evaluate(() => window.__oth.coop.session.callEvent('king').then(() => 'called', (e) => e.message))) === 'called', 'Asha calls king of the hill')
await sleep(1200)
const es = await Promise.all([A, B, C].map(ev))
check(es.every((e) => e?.kind === 'king' && e.course === HILL), `the island's hill on every screen (${es.map((e) => e?.course).join(', ')})`)
const c0 = await card(B)
check(/Island Lookout/.test(c0?.title ?? ''), `Ravi's card: "${c0?.title}" / "${c0?.line}"`)
check(Math.hypot(es[0].target.x - K.start[0], es[0].target.z - K.start[1]) < 1, `the mark on the start by the bridge (${es[0].target.x.toFixed(1)}, ${es[0].target.z.toFixed(1)})`)
await A.screenshot({ path: `${out}/1_called.png` })

console.log('\n— 2 · all in —')
// (not ON the start's point: something solid stands there, and the car was set down clear of it 26 m off — out of
//  the ring when the call closed, now and then; 2026-12-11)
await put(A, K.start[0], K.start[1] - 5); await put(B, K.start[0] + 5, K.start[1]); await put(C, K.start[0] - 5, K.start[1] + 2)
check(await phase(A, 'run', 20000), 'all three in: it runs')
console.log('   (at the run:', JSON.stringify({ entrants: (await ev(A))?.entrants, sids: await Promise.all([A, B, C].map((p) => p.evaluate(() => window.__oth.coop.session.me.sid))), cars: await Promise.all([A, B, C].map((p) => p.evaluate(() => [+window.__oth.car.pos.x.toFixed(1), +window.__oth.car.pos.z.toFixed(1)]))), start: K.start }), ')')
const t = (await ev(A)).target
check(Math.hypot(t.x - K.top[0], t.z - K.top[1]) < 1 && t.r === EV.kinds.king.ringRadius, `the mark on the hill's top, the ${t.r} m ring (${t.x.toFixed(1)}, ${t.z.toFixed(1)})`)

console.log('\n— 3 · the top —')
await put(A, K.top[0], K.top[1], 1500)
const ay = await A.evaluate(() => window.__oth.car.pos.y)
check(Math.abs(ay - K.top[2]) < 1.5, `Asha's car on the top (${ay.toFixed(1)} m; the top ${K.top[2]})`)
await sleep(3500)
const s1 = await secs(A)
check(s1 >= 3, `alone on it, king: "${(await card(A))?.line}"`)
await A.bringToFront(); await A.screenshot({ path: `${out}/3_king.png` })
await put(B, K.top[0] + 5, K.top[1] + 2, 1500)
const s2 = await secs(A)
await sleep(3000)
const s3 = await secs(A)
console.log('   (Ravi by the top:', JSON.stringify({ his: await B.evaluate(() => { const c = window.__oth.car; return [+c.pos.x.toFixed(1), +c.pos.y.toFixed(1), +c.pos.z.toFixed(1), +(c.speedKmh ?? 0).toFixed(1)] }), onA: await A.evaluate(() => window.__oth.coop.remotes.list.filter((r) => r.name === 'Ravi').map((r) => [+r.x.toFixed(1), +r.z.toFixed(1)])), top: K.top, ring: (await ev(A))?.target }), ')')
check(s3 - s2 <= 1, `Ravi beside her: contested — her time stops (${s2} → ${s3} s)`)
await put(B, K.start[0], K.start[1], 1000)
await sleep(3000)
const s4 = await secs(A)
check(s4 - s3 >= 2, `Ravi off the top: hers runs again (${s3} → ${s4} s)`)

console.log('\n— 4 · the end —')
const ended = await A.waitForFunction(() => window.__oth.events.lastResult, { timeout: 200000, polling: 500 }).then(() => true, () => false)
const rows = await A.evaluate(() => window.__oth.events.lastResult)
check(ended && rows?.[0]?.name === 'Asha' && rows[0].place === 1, `over: ${rows?.filter((r) => r.place).map((r) => `${r.place} ${r.name} +${r.pay} ◆`).join(' · ')}`)
await A.bringToFront(); await A.screenshot({ path: `${out}/4_result.png` })
check(errs.length === 0, `no page errors (${errs.slice(0, 3).join(' | ')})`)
for (const b of browsers) await b.close()
console.log(ok ? 'ALL PASS' : 'SOME FAILED')
process.exit(ok ? 0 : 1)
