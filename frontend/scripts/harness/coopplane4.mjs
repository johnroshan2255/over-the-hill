// FOUR IN THE PLANE (Plane.ts seats — docs/PLANE.md §9, the cars' passengers' way, Seats.ts): A flies the Kestrel; B, C, D
// walk up and press F — each into the first free seat (1 the co-pilot's, 2 the back left, 3 the back right), a fifth
// would be told it's full; A takes off and climbs: the three ride with it (their places with the plane's, each seen in
// their seat by the others); F in the air does nothing till it's down and stopped; landed, B gets out; A gets out —
// C and D are put out too (never moved into A's parked car).
//   node scripts/harness/coopplane4.mjs <outdir>     env: PORT (the dev server, 5200), TIER (low), W / H (1280×720)
// Needs: `npm run dev` and the server (`cd backend && cargo run --release`).
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const out = process.argv[2] ?? 'coopshots'
fs.mkdirSync(out, { recursive: true })
const PORT = process.env.PORT || 5200, BASE = `http://localhost:${PORT}`
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const W = Number(process.env.W || 1280), H = Number(process.env.H || 720)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const api = async (method, path, body, token) => {
  const r = await fetch(BASE + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined })
  const j = await r.json().catch(() => null)
  if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${JSON.stringify(j)}`)
  return j
}

// the two players and their world (as the CO-OP screen does it)
const A = await api('POST', '/v1/players', { name: 'Asha' }), B = await api('POST', '/v1/players', { name: 'Ravi' }), C = await api('POST', '/v1/players', { name: 'Meera' }), D = await api('POST', '/v1/players', { name: 'Kiran' })
const world = await api('POST', '/v1/worlds', { name: 'Harness valley', map: 'valley' }, A.token)
for (const P of [B, C, D]) await api('POST', '/v1/worlds/join', { code: world.code }, P.token)
console.log(`world ${world.name} · code ${world.code}`)

const browser = await puppeteer.launch({
  executablePath: CHROME, headless: 'new',
  args: [`--use-angle=${ANGLE}`, '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', `--window-size=${W},${H}`, '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'],
  defaultViewport: { width: W, height: H },
})
const open = async (who) => {
  const ctx = await browser.createBrowserContext() // (its own storage: its own account)
  const page = await ctx.newPage()
  page.on('pageerror', (e) => console.log(`[${who.name} pageerror]`, e.message))
  page.on('console', (m) => { const t = m.text(); if (/error|co-op/i.test(t)) console.log(`[${who.name}]`, t.slice(0, 400)) })
  await page.evaluateOnNewDocument((acct) => localStorage.setItem('overhill.player.v1', JSON.stringify(acct)), { id: who.id, name: who.name, token: who.token })
  await page.goto(`${BASE}/?coop=${world.id}&tier=${process.env.TIER || 'low'}&hour=12&time=0&save=0&dpr=fixed${process.env.EXTRA || ""}`, { waitUntil: 'load' })
  await page.waitForFunction(() => window.__oth?.ready && window.__oth.coop, { timeout: 120_000, polling: 250 })
  return page
}

const pa = await open(A), pb = await open(B), pc = await open(C), pd = await open(D)
await sleep(2500)
let ok = true
const check = (c, what, d = '') => { console.log(`${c ? 'PASS' : 'FAIL'}  ${what}${d ? '  (' + d + ')' : ''}`); if (!c) ok = false }
for (const p of [pa, pb, pc, pd]) await p.waitForFunction(() => window.__oth.plane?.ready, { timeout: 120000 })
// A: out of the car, into A's own plane (in A's bay on Stillwater Field)
await pa.evaluate(() => window.__oth.foot()); await sleep(3500)
await pa.evaluate(() => window.__oth.boardPlane()); await sleep(2500)
// the others: on foot, set down 5 m off the plane's right side as each one's game draws A's plane; F
// (out of the car first — the exit's own turn done — then set down by the plane)
for (const p of [pb, pc, pd]) await p.evaluate(() => window.__oth.foot())
await sleep(7000)
const board = async (p, who) => {
  const at = await p.evaluate(() => {
    const o = window.__oth, av = [...o.coop.remotes.avatars.values()].find((a) => a.kind === 7 && a.plane)
    if (!av) return null
    const R = av.plane.root, r = R.position.clone().add({ x: 0, y: 0, z: 0 }), right = { x: 1, y: 0, z: 0 }
    const v = R.position.constructor ? new R.position.constructor(4.5, 0, 0.3).applyQuaternion(R.quaternion) : right
    const x = R.position.x + v.x, z = R.position.z + v.z
    o.hero.appear(x, z, Math.atan2(-(R.position.x - x), -(R.position.z - z))); o.footCam()
    return [x, z]
  })
  await sleep(800)
  const prompt = await p.evaluate(() => document.querySelector('.oth-prompt')?.textContent ?? '')
  console.log(who, 'sees', JSON.stringify(await p.evaluate(() => { const o = window.__oth, R = o.coop.remotes, h = o.hero.pos
    const near = R.carsNear(h.x, h.z, 9), host = near.length ? R.seatHost(near[0]) : null
    return { onFoot: o.onFoot, state: o.hero.state, near, host: host ? { id: host.id, seats: host.seats.length, speed: +host.speed.toFixed(2), d: +Math.hypot(host.car.root.position.x - h.x, host.car.root.position.z - h.z).toFixed(1) } : null, avatars: [...R.avatars.values()].map((a) => ({ k: a.kind, plane: !!a.plane })) } })))
  await p.evaluate(() => window.__oth.foot())
  for (let i = 0; i < 40; i++) { await sleep(250); const ps = await p.evaluate(() => window.__oth.passenger); if (ps?.phase === 'seated') break }
  const ps = await p.evaluate(() => window.__oth.passenger)
  console.log(`${who}: set down at ${at?.map((v) => v.toFixed(0))}, the prompt "${prompt}", now`, JSON.stringify(ps))
  return ps
}
const sb = await board(pb, 'Ravi'), sc = await board(pc, 'Meera'), sd = await board(pd, 'Kiran')
const seats = [sb, sc, sd].map((s) => s?.seat).sort()
check([sb, sc, sd].every((s) => s?.phase === 'seated'), 'B, C and D all seated in A\'s plane', seats.join(','))
check(JSON.stringify(seats) === '[1,2,3]', 'each in a seat of their own: 1 the co-pilot\'s, 2 the back left, 3 the back right', seats.join(','))
// a fifth: A's own plane is full — B tries again from outside? (the server says the seats are taken: asked of C's seat)
const full = await pb.evaluate(async () => { try { await window.__oth.coop.session.seat([...window.__oth.coop.remotes.avatars.values()].find((a) => a.kind === 7).r.sid, 3); return 'allowed' } catch (e) { return String(e.message ?? e) } })
check(/taken/.test(full), 'a seat already taken is refused by the server', full)
// what A's game draws: three walkers sat in A's plane
const inA = await pa.evaluate(() => [...window.__oth.coop.remotes.avatars.values()].map((a) => ({ kind: a.kind, seated: !!a.hero?.seated, seat: a.seatAt?.seat ?? null })))
check(inA.filter((a) => a.kind === 5 && a.seated).length === 3, "A's game draws the three sat in A's plane", JSON.stringify(inA))
await pa.evaluate(() => { const o = window.__oth, R = o.plane.root, b = R.position.clone(), v = new b.constructor(-6, 2.2, 2.5).applyQuaternion(R.quaternion); o.camAt([b.x + v.x, b.y + v.y, b.z + v.z, b.x, b.y + 0.4, b.z]) })
await sleep(500)
await pa.screenshot({ path: `${out}/a_passengers_aboard.png` })
await pa.evaluate(() => window.__oth.camAt())
// A takes off and climbs (a test pilot on A's controls: full power, the flaps a notch, eased off at 52 kt, a climb)
await pa.evaluate(() => {
  const o = window.__oth, pl = o.plane
  pl.sim.ctl.flaps = 2
  pl.pilot = (s) => { const c = s.ctl, kt = s.airspeed / 0.5144; c.throttle = 1; c.pitch = s.grounded ? (kt > 52 ? 0.35 : 0) : Math.max(-0.5, Math.min(0.6, (0.12 - Math.asin(s.v.y / Math.max(1, s.speed))) * 3)); c.roll = -s.bank * 2 }
})
// F pressed by B in the air: nothing — held till it's down (A climbing — heavier with three aboard)
for (let i = 0; i < 60; i++) { await sleep(500); const h = await pa.evaluate(() => { const s = window.__oth.plane.sim; return s.p.y - window.__oth.world.map.height(s.p.x, s.p.z) }); if (h > 35) break }
console.log('A\'s mass with three aboard', await pa.evaluate(() => window.__oth.plane.sim.mass), await pa.evaluate(() => { const s = window.__oth.plane.sim; return JSON.stringify({ flying: window.__oth.flying, eng: s.engine, rpm: Math.round(s.rpm), thr: s.ctl.throttle, brk: s.ctl.brake, fuel: +s.fuelTotal.toFixed(1), spd: +s.speed.toFixed(2), gr: s.grounded, gear: s.gear, wreck: s.wrecked, prop: s.propBent, water: s.inWater, pilot: !!window.__oth.plane.pilot }) }))
const air = await pa.evaluate(() => { const s = window.__oth.plane.sim; return { agl: +(s.p.y - window.__oth.world.map.height(s.p.x, s.p.z)).toFixed(1), kt: +(s.airspeed / 0.5144).toFixed(0) } })
await pb.evaluate(() => window.__oth.foot()); await sleep(800)
const bAir = await pb.evaluate(() => ({ p: window.__oth.passenger, you: window.__oth.youPos() }))
const aPos = await pa.evaluate(() => { const p = window.__oth.plane.pos; return { x: p.x, y: p.y, z: p.z } })
console.log('A in the air', JSON.stringify(air), 'B', JSON.stringify(bAir))
check(air.agl > 20, 'A took off with three aboard', `${air.agl} m up, ${air.kt} kt`)
check(bAir.p?.phase === 'seated' && Math.hypot(bAir.you.x - aPos.x, bAir.you.z - aPos.z) < 15 && Math.abs(bAir.you.y - aPos.y) < 8, 'B rides with it — and F in the air leaves B in the seat', `B ${bAir.you.y.toFixed(0)} m, A ${aPos.y.toFixed(0)} m`)
for (const [p, n] of [[pb, 'b'], [pc, 'c']]) { await p.keyboard.press('KeyV'); await sleep(1200); await p.screenshot({ path: `${out}/${n}_passenger_fpp_air.png` }); await p.keyboard.press('KeyV') }
await pd.screenshot({ path: `${out}/d_passenger_tpp_air.png` })
// down: A's plane put back on the strip and stopped (R) — B, who asked in the air, gets out by itself once it's still
await pa.evaluate(() => { window.__oth.plane.pilot = null; window.__oth.plane.reset() })
for (let i = 0; i < 30; i++) { await sleep(500); if ((await pb.evaluate(() => window.__oth.onFoot && !window.__oth.passenger))) break }
const bOut = await pb.evaluate(() => ({ onFoot: window.__oth.onFoot, p: window.__oth.passenger }))
check(bOut.onFoot && !bOut.p, 'landed and stopped: B out (the F pressed in the air kept)', JSON.stringify(bOut))
// A gets out: C and D put out — on foot, not in A's car
await sleep(1500)
await pa.evaluate(() => window.__oth.leavePlane()); await sleep(5000)
const cd = await Promise.all([pc, pd].map((p) => p.evaluate(() => ({ onFoot: window.__oth.onFoot, p: window.__oth.passenger }))))
check(cd.every((s) => s.onFoot && !s.p), 'A out: C and D put out too, on foot', JSON.stringify(cd))
console.log(ok ? '\nall passed' : '\nFAILED')
await browser.close()
process.exit(ok ? 0 : 1)
