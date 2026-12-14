// coopwet.mjs [outDir] — STUCK IN A WETLAND, PULLED OUT BY ANOTHER PLAYER (2026-12-12, docs/PLAN_wetland.md — the
// user: "if users get stuck in those places then others with powerful cars can help them"). Two players in co-op, each
// in their own browser:
//   1 every game draws the same wetlands (the field is the map's: the zone and the water at the same points in both)
//   2 B in a road car (e30) drives off the dry into a wetland's water, W held: it bogs down; W and S get it nowhere
//   3 A in a 4×4 (powerline) behind it on the dry: E, the pointer on B's car — its rear hitch —, a click: hooked
//   4 A backs away (S): B is drawn out of the water backwards, in B's own game; A sees it out too
//   node scripts/harness/coopwet.mjs <outdir>   env: PORT (5200), TIER (low), CAR_A (powerline), CAR_B (e30)   (the server on :5280)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const out = process.argv[2] ?? 'vg/coopwet'
fs.mkdirSync(out, { recursive: true })
const PORT = process.env.PORT || 5200, BASE = `http://localhost:${PORT}`
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (c, what) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${what}`); if (!c) ok = false }
const api = async (method, path, body, token) => {
  const r = await fetch(BASE + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined })
  const j = await r.json().catch(() => null)
  if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${JSON.stringify(j)}`)
  return j
}
const accts = []
for (const n of ['Asha', 'Ravi']) accts.push(await api('POST', '/v1/players', { name: n }))
const world = await api('POST', '/v1/worlds', { name: 'Wet valley', map: 'valley' }, accts[0].token)
await api('POST', '/v1/worlds/join', { code: world.code }, accts[1].token)
const errs = [], browsers = []
const open = async (who, car) => {
  const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 600000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--window-size=960,540', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] })
  browsers.push(b)
  const page = await b.newPage()
  await page.setViewport({ width: 960, height: 540 })
  page.on('pageerror', (e) => { errs.push(`${who.name}: ${e.message}`); console.log(`[${who.name} pageerror]`, e.message) })
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) { errs.push(`${who.name}: ${m.text().slice(0, 200)}`); console.log(`[${who.name}]`, m.text().slice(0, 300)) } })
  await page.evaluateOnNewDocument((acct) => localStorage.setItem('overhill.player.v1', JSON.stringify(acct)), { id: who.id, name: who.name, token: who.token })
  await page.goto(`${BASE}/?coop=${world.id}&tier=${process.env.TIER || 'low'}&hour=12&time=0&save=0&dpr=fixed&weaponsites=0&weather=clear&sound=0&tour=0&tips=0&intro=0&car=${car}${process.env.Q ? '&' + process.env.Q : ''}`, { waitUntil: 'load', timeout: 120_000 })
  await page.waitForFunction(() => window.__oth?.ready && window.__oth.coop, { timeout: 180_000, polling: 250 })
  return page
}
const A = await open(accts[0], process.env.CAR_A || 'powerline'), B = await open(accts[1], process.env.CAR_B || 'e30')
await sleep(6000)
const sid = (p) => p.evaluate(() => window.__oth.coop.session.me.sid)
const sB = await sid(B)
const front = (p) => p.bringToFront()
const wait = async (p, f, arg, ms = 12000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await p.evaluate(f, arg)) return true; await sleep(150) } return false }
const shoot = async (p, name) => { await front(p); await sleep(250); await p.screenshot({ path: `${out}/${name}.png` }) }
const key = async (p, code, holdMs = 60) => { await p.keyboard.down(code); await sleep(holdMs); await p.keyboard.up(code) }
const me = (p) => p.evaluate(() => { const o = window.__oth, c = o.car, w = o.world.map.wetAt(c.pos.x, c.pos.z); return { x: c.pos.x, z: c.pos.z, kmh: c.speedKmh, water: w[0], mud: o.world.map.mudAt(c.pos.x, c.pos.z) } })
const put = (p, x, z, h) => p.evaluate((x, z, h) => { const o = window.__oth; o.car.physics.follow(x, z); o.car.placeAt(x, z, h) }, x, z, h)
const hold = async (p, code, ms) => { await front(p); await p.keyboard.down(code); await sleep(ms); await p.keyboard.up(code) }

// 1. the same wetlands in both games: the zone and the water at 400 points
const probe = (p) => p.evaluate(() => { const m = window.__oth.world.map, r = []; for (let k = 0; k < 400; k++) { const x = -3000 + (k % 20) * 300 + 37, z = -3000 + Math.floor(k / 20) * 300 + 11; const w = m.wetAt(x, z); r.push(+m.wetZone(x, z).toFixed(3), +w[0].toFixed(3)) } return r })
const pa = await probe(A), pb = await probe(B)
check(pa.length === pb.length && pa.every((v, i) => v === pb[i]) && pa.some((v) => v > 0.5), `1 the same wetlands in both games (${pa.filter((v, i) => i % 2 === 1 && v > 0.5).length} of 400 points in water)`)

// the place: a wetland with 18 m of water ahead of 36 m of dry, level ground, nothing standing on the way
const spot = await A.evaluate(() => {
  const o = window.__oth, m = o.world.map, T = o.world.trees
  for (let r = 0; r < 4000; r += 40) for (let a = 0; a < 6.283; a += 0.04) {
    const x = Math.cos(a) * r, z = Math.sin(a) * r
    if (m.wetAt(x, z)[0] < 0.95 || m.roadEdge(x, z) < 7.9 || m.trailDist(x, z) < 7.9) continue
    for (let q = 0; q < 16; q++) {
      const dx = Math.cos(q * 0.3927), dz = Math.sin(q * 0.3927)
      let good = true
      // (30 m of water ahead — a channel a road car can splash across to an island is no test of being stuck)
      for (let d = 0; d <= 15 && good; d += 3) if (m.wetAt(x + dx * d, z + dz * d)[0] < 0.5) good = false
      // (dry from 6 m behind the edge — B is pulled back out the way it went in, and must come out onto the dry)
      for (let d = 6; d <= 36 && good; d += 3) if (m.wetAt(x - dx * d, z - dz * d)[1] > 0.3) good = false
      if (!good) continue
      const sx = x - dx * 30, sz = z - dz * 30
      if (Math.abs(m.height(x + dx * 30, z + dz * 30) - m.height(sx, sz)) > 5 || m.waterAt(sx, sz) !== null) continue
      // (the way in level: a road car met a dirt bank short of the water and stood there at 0 km/h)
      const h0 = m.height(x, z)
      for (let d = -36; d <= 30 && good; d += 3) if (Math.abs(m.height(x + dx * d, z + dz * d) - h0) > 2.5 || Math.abs(m.height(x + dx * (d + 3), z + dz * (d + 3)) - m.height(x + dx * d, z + dz * d)) > 0.6) good = false
      if (!good) continue
      for (let d = -36; d <= 20 && good; d += 2.5) if ((T.standingNear(x + dx * d, z + dz * d, 3.5, 0.5)?.length ?? 0) > 0) good = false
      // (and no boulder on the way: a car that met one short of the water stood still at 0 km/h)
      for (let d = -36; d <= 32 && good; d += 4) { const rk = []; o.car.physics.near(x + dx * d, z + dz * d, 4, [], rk); if (rk.length) good = false }
      if (good) return { x, z, dx, dz }
    }
  }
  return null
})
if (!spot) { console.log('no wetland found'); for (const b of browsers) await b.close(); process.exit(1) }
console.log(`  the wetland's edge at (${spot.x.toFixed(0)}, ${spot.z.toFixed(0)}), the water along (${spot.dx.toFixed(2)}, ${spot.dz.toFixed(2)})`)
const into = Math.atan2(-spot.dx, -spot.dz)   // (facing along the water's way — forward is −z turned by the heading)

// 2. B drives in and bogs down
await put(A, spot.x - spot.dx * 60, spot.z - spot.dz * 60, into)   // (A out of the way meanwhile)
await put(B, spot.x - spot.dx * 26, spot.z - spot.dz * 26, into)
await sleep(3000)
await hold(B, 'KeyW', 12000)
let b1 = await me(B)
console.log(`  B after 12 s of W: ${b1.water.toFixed(2)} water under it, ${b1.kmh.toFixed(0)} km/h, ${((b1.x - spot.x) * spot.dx + (b1.z - spot.z) * spot.dz).toFixed(1)} m into the wetland`)
await hold(B, 'KeyW', 4000)
const b2 = await me(B)
await hold(B, 'KeyS', 4000)
const b3 = await me(B)
const fw = Math.hypot(b2.x - b1.x, b2.z - b1.z), bw = Math.hypot(b3.x - b2.x, b3.z - b2.z)
// (bogged: it can't back out the way it came, and forward it only crawls on deeper — under 6 km/h)
check(b3.water > 0.5 && fw / 4 * 3.6 < 6 && bw < 2.5, `2 B bogged down in the water (water ${b3.water.toFixed(2)}, mud ${b3.mud.toFixed(2)}): W 4 s → ${fw.toFixed(1)} m (a crawl, ${(fw / 4 * 3.6).toFixed(1)} km/h), S 4 s → ${bw.toFixed(1)} m`)
await shoot(B, '2-B-stuck')

// 3. A behind it on the dry, facing it: E, the pointer on B's car, a click
const bIn = (b3.x - spot.x) * spot.dx + (b3.z - spot.z) * spot.dz
const aAt = Math.max(-14, bIn - 21)   // (the line's 25 m: A's nose ~16 m from B's back)
await put(A, spot.x + spot.dx * aAt, spot.z + spot.dz * aAt, into)
await sleep(3500)
await front(A)
if (!(await A.evaluate(() => window.__oth.winch.aiming))) { await key(A, 'KeyE'); await sleep(350) }
const s = await A.evaluate((who) => { const o = window.__oth, c = o.coop.remotes.towCar(who), q = c.root.position, cam = o.camera, M = cam.matrixWorldInverse.elements, P = cam.projectionMatrix.elements
  const x = q.x, y = q.y + 0.8, z = q.z, vx = M[0] * x + M[4] * y + M[8] * z + M[12], vy = M[1] * x + M[5] * y + M[9] * z + M[13], vz = M[2] * x + M[6] * y + M[10] * z + M[14], w = -vz
  return { x: (P[0] * vx + P[8] * vz) / w * 0.5 * innerWidth + innerWidth / 2, y: -(P[5] * vy + P[9] * vz) / w * 0.5 * innerHeight + innerHeight / 2 } }, sB)
await A.mouse.move(s.x, s.y, { steps: 5 }); await sleep(500)
const pointed = await A.evaluate(() => window.__oth.winch.pointed), label = await A.evaluate(() => document.querySelector('.oth-winch-aim span')?.textContent ?? '')
await shoot(A, '3-A-aims-at-B')
await A.mouse.down(); await sleep(40); await A.mouse.up()
const hooked = await wait(A, () => window.__oth.winch.state === 'hooked', null, 4000)
check(!!pointed?.ok && hooked, `3 A on the dry behind B: the pointer on B's car ("${label}"), a click — hooked`)

// 4. A backs away: B drawn out of the water
const b4 = await me(B)
await front(A)
await A.keyboard.down('KeyS')
const tr = []
for (let i = 0; i < 44; i++) { await sleep(700); const bb = await me(B), aa = await me(A), wa = await A.evaluate(() => { const w = window.__oth.winch, sm = window.__oth.car.sim, sl = sm.wheelSlip, D = sm.drivetrain; return { T: w.tension, len: w.len, sl: sl.map((x) => x.toFixed(1)).join('') + ' ' + (D ? D.selector + D.gear + ' g' + D.gas.toFixed(2) + ' b' + D.brake.toFixed(2) + ' thr' + sm.controls.throttle.toFixed(1) + ' tw' + !!sm.controls.towed + ' we' + D.we.toFixed(0) + ' cl' + D.clutch.toFixed(2) + ' om' + [...D.omega].map((x) => x.toFixed(1)).join(',') + ' ct' + sm.wheels.map((x) => (x.contact ? 1 : 0)).join('') + ' p' + sm.body.translation().x.toFixed(1) + ',' + sm.body.translation().z.toFixed(1) + ' mode ' + sm.mode : 'noD') } }), wb = await B.evaluate(() => { const w = window.__oth.winch, s = window.__oth.car.sim; return { F: w.felt, sl: s.wheelSlip.map((x) => x.toFixed(1)).join('') } }); tr.push(`${aa.kmh.toFixed(0)}/${bb.kmh.toFixed(0)}/${bb.water.toFixed(1)} T${(wa.T / 1000).toFixed(0)} F${(wb.F / 1000).toFixed(0)} L${wa.len.toFixed(1)} a${wa.sl} b${wb.sl}`) }
await A.keyboard.up('KeyS')
await sleep(1500)
const b5 = await me(B)
const pulled = Math.hypot(b5.x - b4.x, b5.z - b4.z)
console.log(`  A km/h / B km/h / water under B, every 0.7 s:\n    ${tr.join('\n    ')}`)
check(pulled > 6 && b5.water < 0.3, `4 A backs away: B drawn ${pulled.toFixed(1)} m, out of the water (water under it ${b5.water.toFixed(2)})`)
const seen = await A.evaluate((who) => { const c = window.__oth.coop.remotes.towCar(who); return c ? { x: c.root.position.x, z: c.root.position.z } : null }, sB)
check(!!seen && Math.hypot(seen.x - b5.x, seen.z - b5.z) < 3, `   A sees B out too (${seen ? Math.hypot(seen.x - b5.x, seen.z - b5.z).toFixed(1) : '?'} m from where B has it)`)
await shoot(A, '4-A-pulled-B-out'); await shoot(B, '4b-B-out')
check(errs.length === 0, `no errors (${errs.length})`)
console.log(ok ? 'ALL PASS' : 'SOME FAILED')
for (const b of browsers) await b.close()
process.exit(ok ? 0 : 1)
