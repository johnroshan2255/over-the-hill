// THE PILOT DROPS OUT MID-AIR (co-op — docs/PLANE.md §9.3; main.ts seatedCut / takeOverPlane, Remotes.ts planesGone):
// A flies the Kestrel with B in the co-pilot's seat and C in the back; A's game closes in the air. B — the lowest seat
// aboard — must have the controls within a few seconds: B's own Kestrel where A's was, flying as it flew; C sat in it.
// (Since 2026-12-12 THE SERVER PICKS — docs/PLAN_fuel_chute.md §6.2: three aboard, one of the two at random, the same on
//  every screen: "B" below is whichever took it, "C" the other.)
// Then B puts it down off its bay, damaged, and gets out: C must see B's plane PARKED there, broken as B's is (slot 3,
// `pdmg`).
//   node scripts/harness/coopplanedrop.mjs <outdir>     env: PORT (the dev server, 5200), TIER (low)
// Needs: `npm run dev` and the server (`cd backend && cargo run --release`).
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const out = process.argv[2] ?? 'coopshots'
fs.mkdirSync(out, { recursive: true })
const PORT = process.env.PORT || 5200, BASE = `http://localhost:${PORT}`
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const W = 1280, H = 720
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const api = async (method, path, body, token) => {
  const r = await fetch(BASE + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined })
  const j = await r.json().catch(() => null)
  if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${JSON.stringify(j)}`)
  return j
}
const A = await api('POST', '/v1/players', { name: 'Asha' }), B = await api('POST', '/v1/players', { name: 'Ravi' }), C = await api('POST', '/v1/players', { name: 'Meera' })
const world = await api('POST', '/v1/worlds', { name: 'Harness valley', map: 'valley' }, A.token)
for (const P of [B, C]) await api('POST', '/v1/worlds/join', { code: world.code }, P.token)
const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: [`--use-angle=${ANGLE}`, '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', `--window-size=${W},${H}`, '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], defaultViewport: { width: W, height: H } })
const open = async (who) => {
  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  page.on('pageerror', (e) => console.log(`[${who.name} pageerror]`, e.message))
  page.on('console', (m) => { const t = m.text(); if (/error/i.test(t) && !/AudioContext/.test(t)) console.log(`[${who.name}]`, t.slice(0, 300)) })
  await page.evaluateOnNewDocument((acct) => localStorage.setItem('overhill.player.v1', JSON.stringify(acct)), { id: who.id, name: who.name, token: who.token })
  await page.goto(`${BASE}/?coop=${world.id}&tier=${process.env.TIER || 'low'}&hour=12&time=0&save=0&dpr=fixed`, { waitUntil: 'load' })
  await page.waitForFunction(() => window.__oth?.ready && window.__oth.coop && window.__oth.plane?.ready, { timeout: 180_000, polling: 250 })
  return { page, ctx }
}
const a = await open(A), b = await open(B), c = await open(C)
const pa = a.page
let pb = b.page, pc = c.page
await sleep(2500)
let ok = true
const check = (v, what, d = '') => { console.log(`${v ? 'PASS' : 'FAIL'}  ${what}${d ? '  (' + d + ')' : ''}`); if (!v) ok = false }
await pa.evaluate(() => window.__oth.foot()); await sleep(3500)
await pa.evaluate(() => window.__oth.boardPlane()); await sleep(2500)
for (const p of [pb, pc]) await p.evaluate(() => window.__oth.foot())
await sleep(7000)
// (each set down 4.5 m off the plane's right side as their game draws it; F)
const board = async (p) => {
  await p.evaluate(() => {
    const o = window.__oth, av = [...o.coop.remotes.avatars.values()].find((x) => x.kind === 7 && x.plane)
    const R = av.plane.root, v = new R.position.constructor(4.5, 0, 0.3).applyQuaternion(R.quaternion), x = R.position.x + v.x, z = R.position.z + v.z
    o.hero.appear(x, z, Math.atan2(-(R.position.x - x), -(R.position.z - z))); o.footCam()
  })
  await sleep(800)
  await p.evaluate(() => window.__oth.foot())
  for (let i = 0; i < 40; i++) { await sleep(250); const ps = await p.evaluate(() => window.__oth.passenger); if (ps?.phase === 'seated') break }
  return p.evaluate(() => window.__oth.passenger)
}
const sb = await board(pb), sc = await board(pc)
check(sb?.phase === 'seated' && sc?.phase === 'seated', 'B and C seated in A\'s plane', `B seat ${sb?.seat}, C seat ${sc?.seat}`)
// A takes off and climbs
await pa.evaluate(() => {
  const pl = window.__oth.plane
  pl.sim.ctl.flaps = 2
  pl.pilot = (s) => { const c = s.ctl, kt = s.airspeed / 0.5144; c.throttle = 1; c.pitch = s.grounded ? (kt > 52 ? 0.35 : 0) : Math.max(-0.5, Math.min(0.6, (0.1 - Math.asin(s.v.y / Math.max(1, s.speed))) * 3)); c.roll = -s.bank * 2; if (!s.grounded) s.ctl.flaps = 0 }
})
for (let i = 0; i < 80; i++) { await sleep(500); const h = await pa.evaluate(() => { const s = window.__oth.plane.sim; return s.p.y - window.__oth.world.map.height(s.p.x, s.p.z) }); if (h > 70) break }
const last = await pa.evaluate(() => { const s = window.__oth.plane.sim, m = window.__oth.world.map; return { x: s.p.x, y: s.p.y, z: s.p.z, agl: s.p.y - m.height(s.p.x, s.p.z), v: s.speed } })
console.log('A in the air', JSON.stringify(last))
check(last.agl > 40, 'A climbed out with two aboard', `${last.agl.toFixed(0)} m up at ${last.v.toFixed(0)} m/s`)
// A's game CLOSES mid-air
await a.ctx.close()
const t0 = Date.now()
let took = null
const both = [pb, pc]
for (let i = 0; i < 40 && !took; i++) {
  await sleep(250)
  for (const q of both) {
  const s = await q.evaluate(() => { const o = window.__oth, s = o.plane.sim, m = o.world.map; return { flying: o.flying, x: s.p.x, y: s.p.y, z: s.p.z, agl: s.p.y - m.height(s.p.x, s.p.z), v: s.speed, eng: s.engine, p: o.passenger } })
  if (s.flying) { took = { ...s, ms: Date.now() - t0 }; if (q === pc) both.reverse(); break }
  }
}
// ("B" the one who took it)
if (took && both[0] === pc) { const t = pb; pb = pc; pc = t }
console.log('B after A dropped', JSON.stringify(took))
check(!!took, 'B has the controls', took ? `${took.ms} ms after A's game closed` : 'never')
if (took) {
  const d = Math.hypot(took.x - last.x, took.z - last.z)
  check(d < 250 && took.agl > 25 && took.v > 22 && took.eng, 'B\'s Kestrel where A\'s was, flying as it flew', `${d.toFixed(0)} m from A's last, ${took.agl.toFixed(0)} m up, ${took.v.toFixed(0)} m/s, engine ${took.eng}`)
}
await sleep(2500)
const cNow = await pc.evaluate(() => ({ p: window.__oth.passenger, me: window.__oth.coop.session.me.sid }))
const bSid = await pb.evaluate(() => window.__oth.coop.session.me.sid)
console.log('C now', JSON.stringify(cNow), 'B is', bSid)
check(cNow.p?.phase === 'seated' && cNow.p.to === bSid, 'C sat on in B\'s plane', JSON.stringify(cNow.p))
await pb.screenshot({ path: `${out}/b_has_the_controls.png` })
// keep it flying a while (B's hands: the same test pilot, level) — C rides with it
await pb.evaluate(() => { window.__oth.plane.pilot = (s) => { const c = s.ctl; c.throttle = 0.75; c.pitch = Math.max(-0.5, Math.min(0.6, (0.0 - Math.asin(s.v.y / Math.max(1, s.speed))) * 3)); c.roll = -s.bank * 2 } })
await sleep(4000)
const ride = await Promise.all([pb.evaluate(() => { const p = window.__oth.plane.pos; return [p.x, p.y, p.z] }), pc.evaluate(() => { const p = window.__oth.youPos(); return [p.x, p.y, p.z] })])
check(Math.hypot(ride[0][0] - ride[1][0], ride[0][2] - ride[1][2]) < 15 && Math.abs(ride[0][1] - ride[1][1]) < 8, 'C rides in B\'s plane', `${Math.hypot(ride[0][0] - ride[1][0], ride[0][2] - ride[1][2]).toFixed(1)} m apart`)
await pc.screenshot({ path: `${out}/c_rides_with_b.png` })
// B: put down 150 m down the home strip from its bay, the prop bent; out — C sees it parked there, broken
await pb.evaluate(() => {
  const o = window.__oth, pl = o.plane, s = pl.sim
  pl.pilot = null
  pl.reset()
  const h = s.heading, x = s.p.x - Math.sin(h) * 150, z = s.p.z - Math.cos(h) * 150
  s.place(x, z, h); s.jumped(); s.propBent = true; s.engine = false
})
await sleep(2500)
await pb.evaluate(() => window.__oth.leavePlane())
await sleep(5000)
const bPlane = await pb.evaluate(() => { const p = window.__oth.plane.pos; return { x: p.x, z: p.z, bits: window.__oth.plane.damageBits, away: window.__oth.plane.awayFromBay } })
const seen = await pc.evaluate((sid) => { const av = window.__oth.coop.remotes.avatars.get(sid); return av ? { plane: !!av.plane, visible: !!av.plane?.root.visible, x: av.plane?.root.position.x, z: av.plane?.root.position.z, pdmg: av.r.pdmg } : null }, bSid)
console.log('B\'s plane', JSON.stringify(bPlane), 'C sees', JSON.stringify(seen))
check(!!seen?.visible && Math.hypot(seen.x - bPlane.x, seen.z - bPlane.z) < 3, 'C sees B\'s plane parked where B left it', seen ? `${Math.hypot(seen.x - bPlane.x, seen.z - bPlane.z).toFixed(1)} m off` : '')
check(!!seen && seen.pdmg === bPlane.bits && (seen.pdmg & 128) !== 0, 'broken as B\'s is (its pdmg: the prop)', `${seen?.pdmg} vs ${bPlane.bits}`)
await pc.evaluate((sid) => { const av = window.__oth.coop.remotes.avatars.get(sid), p = av.plane.root.position, me = window.__oth.youPos(); window.__oth.camAt([p.x + 9, p.y + 3, p.z + 9, p.x, p.y, p.z]) }, bSid)
await sleep(500)
await pc.screenshot({ path: `${out}/c_sees_b_parked.png` })
console.log(ok ? '\nall passed' : '\nFAILED')
await browser.close()
process.exit(ok ? 0 : 1)
