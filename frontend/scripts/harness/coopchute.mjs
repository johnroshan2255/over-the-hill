// coopchute.mjs — THE PARACHUTE IN CO-OP (2026-12-12, docs/PLAN_fuel_chute.md §6.2, §6.5 — the user: "only parachute
// user can get out, else just go and crash. but while flying the one who drives leaves, other get control randomly if 4
// users there. if 2 users then the next one gets"):
//   1 FOUR ABOARD — A flies the Kestrel, B, C and D in its seats, 400 m up; A jumps (a parachute): ONE of B, C, D has the
//     controls (the server's pick), the same one on all four screens; the other two sit on in the new pilot's plane;
//     everyone sees A fall, the canopy open, A land on foot; A's own plane home to its bay
//   2 A PASSENGER WITHOUT ONE: F in flight — still sat, told why
//   3 A PASSENGER WITH ONE: out — falling, seen by the others; the plane flies on with its pilot
//   4 TWO ABOARD: the new pilot jumps — the one left has the controls
//   node scripts/harness/coopchute.mjs <outdir>     env: PORT (the dev server, 5200), TIER (low)
// Needs: `npm run dev` and a server (`cd backend && cargo run --release`) — a fresh one, never the live box's.
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const out = process.argv[2] ?? 'coopchute'
fs.mkdirSync(out, { recursive: true })
const PORT = process.env.PORT || 5200, BASE = `http://localhost:${PORT}`
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const W = 960, H = 540
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const api = async (method, path, body, token) => {
  const r = await fetch(BASE + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined })
  const j = await r.json().catch(() => null)
  if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${JSON.stringify(j)}`)
  return j
}
const NAMES = ['Asha', 'Ravi', 'Meera', 'Dev']
const acct = []
for (const n of NAMES) acct.push(await api('POST', '/v1/players', { name: n }))
const world = await api('POST', '/v1/worlds', { name: 'Harness valley', map: 'valley' }, acct[0].token)
for (const P of acct.slice(1)) await api('POST', '/v1/worlds/join', { code: world.code }, P.token)
const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 300000, args: [`--use-angle=${ANGLE}`, '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', `--window-size=${W},${H}`, '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], defaultViewport: { width: W, height: H } })
const errs = []
const open = async (who) => {
  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  page.on('pageerror', (e) => { errs.push(`${who.name}: ${e.message}`); console.log(`[${who.name} pageerror]`, e.message) })
  await page.evaluateOnNewDocument((acct) => localStorage.setItem('overhill.player.v1', JSON.stringify(acct)), { id: who.id, name: who.name, token: who.token })
  await page.goto(`${BASE}/?coop=${world.id}&tier=${process.env.TIER || 'low'}&hour=12&time=0&save=0&dpr=fixed&tour=0&tips=0&events=0`, { waitUntil: 'load' })
  await page.waitForFunction(() => window.__oth?.ready && window.__oth.coop && window.__oth.plane?.ready, { timeout: 240_000, polling: 250 })
  return page
}
const P = []
for (const a of acct) P.push(await open(a))
const [pa, pb, pc, pd] = P
const sid = await Promise.all(P.map((p) => p.evaluate(() => window.__oth.coop.session.me.sid)))
const nameOf = (s) => NAMES[sid.indexOf(s)] ?? `#${s}`
await sleep(3000)
let ok = true
const check = (v, what, d = '') => { console.log(`${v ? 'PASS' : 'FAIL'}  ${what}${d ? '  (' + d + ')' : ''}`); if (!v) ok = false; return v }
const st = (p) => p.evaluate(() => { const o = window.__oth; return { flying: o.flying, onFoot: o.onFoot, p: o.passenger ? { to: o.passenger.to, seat: o.passenger.spot?.seat, phase: o.passenger.phase } : null, chute: o.fuel.chute(), chutes: o.fuel.chutes, toast: document.querySelector('.oth-toast')?.textContent ?? '' } })
const AUTO = () => { window.__oth.plane.pilot = (s) => { const c = s.ctl; c.throttle = 0.8; c.pitch = Math.max(-0.5, Math.min(0.6, (0.0 - Math.asin(s.v.y / Math.max(1, s.speed))) * 3)); c.roll = -s.bank * 2 } }
const key = async (p, code, ms = 120) => { await p.keyboard.down(code); await sleep(ms); await p.keyboard.up(code) }

// A out of the car, into the Kestrel; B, C, D out of theirs and in at its doors
await pa.evaluate(() => window.__oth.foot()); await sleep(3500)
await pa.evaluate(() => window.__oth.boardPlane()); await sleep(2500)
for (const p of [pb, pc, pd]) await p.evaluate(() => window.__oth.foot())
await sleep(6000)
const board = async (p, k) => {
  await p.evaluate((k) => {
    const o = window.__oth, av = [...o.coop.remotes.avatars.values()].find((x) => x.kind === 7 && x.plane)
    const R = av.plane.root, v = new R.position.constructor(4.5, 0, 0.3 + k * 0.8).applyQuaternion(R.quaternion), x = R.position.x + v.x, z = R.position.z + v.z
    o.hero.appear(x, z, Math.atan2(-(R.position.x - x), -(R.position.z - z))); o.footCam()
  }, k)
  await sleep(900)
  await p.evaluate(() => window.__oth.foot())
  for (let i = 0; i < 48; i++) { await sleep(250); const ps = await p.evaluate(() => window.__oth.passenger); if (ps?.phase === 'seated') break }
  return p.evaluate(() => window.__oth.passenger?.phase)
}
const seated = [await board(pb, 0), await board(pc, 1), await board(pd, 2)]
check(seated.every((s) => s === 'seated'), 'B, C and D seated in A\'s plane', seated.join(', '))
// up: 400 m over the ground where it stands, flying at 50 m/s, the test pilot holding it level
await pa.evaluate(() => {
  const o = window.__oth, pl = o.plane, s = pl.sim, m = o.world.map, h = s.heading
  const P = new pl.pos.constructor(s.p.x, m.height(s.p.x, s.p.z) + 400, s.p.z)
  const q = new pl.root.quaternion.constructor().setFromAxisAngle(new pl.pos.constructor(0, 1, 0), h)
  pl.takeOver(P, q, new pl.pos.constructor(-Math.sin(h) * 50, 0, -Math.cos(h) * 50), 0)
})
await pa.evaluate(AUTO)
await sleep(4000)
const up = await Promise.all([pb, pc, pd].map((p) => p.evaluate(() => { const o = window.__oth, y = o.youPos(); return y.y - o.world.map.height(y.x, y.z) })))
check(up.every((y) => y > 300), 'all three ride up with A', up.map((y) => y.toFixed(0)).join(', '))

// 1 · A JUMPS with three aboard
await pa.evaluate(() => { window.__oth.fuel.chutes = 1 })
console.log('  B before:', JSON.stringify(await pb.evaluate((s) => { const o = window.__oth, r = o.coop.remotes, av = r.avatars.get(s); return { kind: r.kindOf(s), v: av?.planeV, last: av?.planeLast ? [Math.round(performance.now() - av.planeLast.at), av.planeLast.v.length().toFixed(1), av.planeLast.agl.toFixed(0)] : null, fps: o.fps?.() } }, sid[0])))
console.log('  A sees seats:', JSON.stringify(await pa.evaluate(() => [...window.__oth.coop.session.seats])))
await key(pa, 'KeyF'); await pa.evaluate(() => { window.__oth.plane.pilot = null })
for (let i = 0; i < 6; i++) {
  await sleep(150)
  console.log('  B:', JSON.stringify(await pb.evaluate((s) => { const o = window.__oth, r = o.coop.remotes, av = r.avatars.get(s); return { kind: r.kindOf(s), was: av?.kindWas, plane: !!av?.plane, last: av?.planeLast ? [Math.round(performance.now() - av.planeLast.at), av.planeLast.v.length().toFixed(1), av.planeLast.agl.toFixed(0)] : null, gone: !!r.gone(s), pick: r.pickOf(s), seats: [...o.coop.session.seats], p: o.passenger?.phase ?? null } }, sid[0])))
}
let a = await st(pa)
check(!a.flying && a.chute?.phase === 'fall', 'A out with the parachute, falling', JSON.stringify(a.chute))
let taker = -1
const t0 = Date.now()
for (let i = 0; i < 40 && taker < 0; i++) {
  await sleep(250)
  const f = await Promise.all([pb, pc, pd].map((p) => p.evaluate(() => window.__oth.flying)))
  const k = f.indexOf(true)
  if (k >= 0) { taker = sid[k + 1]; if (f.filter(Boolean).length > 1) check(false, 'only ONE has the controls', f.join(',')) }
}
check(taker > 0, 'one of the three has the controls', taker > 0 ? `${nameOf(taker)}, ${Date.now() - t0} ms` : 'nobody')
const PT = P[sid.indexOf(taker)]
if (PT) await PT.evaluate(AUTO)
await sleep(3000)
const others = [pb, pc, pd].filter((p) => p !== PT)
const views = await Promise.all(others.map((p) => st(p)))
check(views.every((v) => v.p?.to === taker && v.p.phase === 'seated'), 'the other two sit on in the new pilot\'s plane — the same pick on their screens', views.map((v) => JSON.stringify(v.p)).join(' '))
const picks = await Promise.all(P.map((p) => p.evaluate((a) => window.__oth.coop.remotes.pickOf(a), sid[0])))
check(picks.filter((x, i) => i !== sid.indexOf(taker) && i !== 0).every((x) => x === taker), 'every screen heard the same pick', picks.map((x) => nameOf(x)).join(', '))
const pos3 = await Promise.all([PT, ...others].map((p) => p.evaluate(() => { const y = window.__oth.youPos(); return [y.x, y.y, y.z] })))
check(pos3.slice(1).every((q) => Math.hypot(q[0] - pos3[0][0], q[2] - pos3[0][2]) < 15), 'the passengers ride in the new pilot\'s plane', pos3.slice(1).map((q) => Math.hypot(q[0] - pos3[0][0], q[2] - pos3[0][2]).toFixed(1)).join(', '))
// A seen falling by the others; then the canopy
const seeA = (p) => p.evaluate((s) => { const av = window.__oth.coop.remotes.avatars.get(s); return av ? { kind: av.kind, clip: av.hero?.playing, canopy: !!av.chute?.canopy.visible, open: av.chuteOpen ?? 0 } : null }, sid[0])
let seen = await Promise.all([pb, pc, pd].map(seeA))
check(seen.every((s) => s?.clip === 'chute_fall' || s?.clip === 'chute_hang'), 'the others see A falling', JSON.stringify(seen))
await key(pa, 'Space', 250)
await sleep(3500)
seen = await Promise.all([pb, pc, pd].map(seeA))
a = await st(pa)
check(a.chute && a.chute.phase !== 'fall', 'A opened it', a.chute?.phase)
check(seen.every((s) => s?.canopy && s.clip === 'chute_hang'), 'the others see A\'s canopy', JSON.stringify(seen))
await pb.evaluate((s) => { const av = window.__oth.coop.remotes.avatars.get(s), p = av.pos; window.__oth.camAt?.([p.x + 14, p.y + 6, p.z + 14, p.x, p.y + 3, p.z]) }, sid[0])
await sleep(600)
await pb.screenshot({ path: `${out}/b_sees_a_canopy.png` })
const home = await pa.evaluate(() => ({ handing: window.__oth.fuel.handing(), away: window.__oth.plane.awayFromBay, flying: window.__oth.plane.flying }))
check(!home.handing && !home.away, 'A\'s own plane home in its bay — the new pilot\'s flies on', JSON.stringify(home))

// 2 · A PASSENGER WITHOUT A PARACHUTE: F — still sat
const [PX, PY] = others
const sx = sid[P.indexOf(PX)], sy = sid[P.indexOf(PY)]
await PX.evaluate(() => { window.__oth.fuel.chutes = 0 })
await key(PX, 'KeyF')
await sleep(1200)
let x = await st(PX)
check(x.p?.phase === 'seated' && !x.chute, `${nameOf(sx)} without a parachute: F in flight — still sat`, JSON.stringify(x.p))
check(/parachute/i.test(x.toast), 'and told why', x.toast)

// 3 · WITH ONE: out — the plane flies on with its pilot
await PX.evaluate(() => { window.__oth.fuel.chutes = 1 })
await key(PX, 'KeyF')
await sleep(700)
x = await st(PX)
check(!x.p && x.chute?.phase === 'fall', `${nameOf(sx)} with one: out, falling`, JSON.stringify(x.chute))
await sleep(2500)
const t1 = await st(PT), y1 = await st(PY)
check(t1.flying && y1.p?.to === taker, 'the plane flies on with its pilot and the other', `${nameOf(taker)} flying ${t1.flying}, ${nameOf(sy)} ${JSON.stringify(y1.p)}`)
const seeX = await PT.evaluate((s) => { const av = window.__oth.coop.remotes.avatars.get(s); return av?.hero?.playing }, sx)
check(seeX === 'chute_fall' || seeX === 'chute_hang', `the pilot sees ${nameOf(sx)} jump`, seeX)

// 4 · TWO ABOARD: the pilot jumps — the one left has the controls
await PT.evaluate(() => { window.__oth.fuel.chutes = 1 })
await key(PT, 'KeyF'); await PT.evaluate(() => { window.__oth.plane.pilot = null })
let y = null
for (let i = 0; i < 40; i++) { await sleep(250); y = await st(PY); if (y.flying) break }
check(!!y?.flying, `two aboard: the pilot jumped — ${nameOf(sy)} has the controls`, JSON.stringify(y))
await PY.evaluate(AUTO)

// A down: on foot
let aDown = null
for (let i = 0; i < 200; i++) { await sleep(500); a = await st(pa); if (!a.chute && a.onFoot) { aDown = a; break } }
check(!!aDown, 'A landed, on foot')
await sleep(2500)
const bSeesA = await pb.evaluate((s) => { const r = window.__oth.coop.remotes, av = r.avatars.get(s); return av ? { canopy: !!av.chute?.canopy.visible, kind: av.kind, flags: av.r.last?.flags, landT: av.landT, open: av.chuteOpen, clip: av.hero?.playing, inView: av.inView } : null }, sid[0])
check(bSeesA && !bSeesA.canopy, 'no canopy over A on the others\' screens once down', JSON.stringify(bSeesA))
check(errs.length === 0, 'no page errors', errs.slice(0, 3).join(' | '))
console.log(ok ? '\nALL PASS' : '\nSOME FAILED')
await browser.close()
process.exit(ok ? 0 : 1)
