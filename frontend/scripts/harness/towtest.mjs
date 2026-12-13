// towtest.mjs [outDir] — THE TOW ROPE BETWEEN PLAYERS, FROM THE SEAT (Winch.ts; 2026-12-10 — the user: "click a key
// and the mouse pointer becomes a small circle … when you click a car it gets attached to the other car's back, then
// that player can pull you to a garage so you can repair; high-power cars can help others climb hills"; the one
// before, 2026-11-25, carried the hook by hand). Three players, each in their own browser, all in their cars:
//   B (the one in trouble) behind A: E, the pointer on A's car — "Asha's car — rear hitch" — a click: hooked, on
//     every screen, on A's car's back
//   C behind A too: the rear hitch is taken — C isn't offered it; the server refuses a second hook on one point
//   THE TOW: A drives off; B, hands off, is pulled along behind — in B's own game (its physics), and on A's screen
//   B winches in: the cars drawn together to a tow bar's length; B holds E: unhooked everywhere
//   TO A GARAGE: A tows B over a garage's circle — it doesn't open for A (towing), it opens for B; the line lets go
//   UP A HILL: B alone on a steep slope, then on A's line — how far each gets in the same time
// Pictures of each (A's page and B's).
//   node scripts/harness/towtest.mjs <outdir>   env: PORT (5200), TIER (low), HILL=x,z (a steep slope looked for from there)   (the server on :5280)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const out = process.argv[2] ?? 'towshots'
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
const names = ['Asha', 'Ravi', 'Chen']
const accts = []
for (const n of names) accts.push(await api('POST', '/v1/players', { name: n }))
const world = await api('POST', '/v1/worlds', { name: 'Tow valley', map: 'valley' }, accts[0].token)
for (const a of accts.slice(1)) await api('POST', '/v1/worlds/join', { code: world.code }, a.token)
const errs = []
const browsers = []
const open = async (who, car) => {
  const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 600000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--window-size=960,540', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], defaultViewport: { width: 960, height: 540 } })
  browsers.push(b)
  const page = await b.newPage()
  page.on('pageerror', (e) => { errs.push(`${who.name}: ${e.message}`); console.log(`[${who.name} pageerror]`, e.message) })
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) { errs.push(`${who.name}: ${m.text().slice(0, 200)}`); console.log(`[${who.name}]`, m.text().slice(0, 300)) } })
  await page.evaluateOnNewDocument((acct) => localStorage.setItem('overhill.player.v1', JSON.stringify(acct)), { id: who.id, name: who.name, token: who.token })
  await page.goto(`${BASE}/?coop=${world.id}&tier=${process.env.TIER || 'low'}&hour=12&time=0&save=0&dpr=fixed&weaponsites=0&weather=clear&sound=0&tour=0&tips=0${car ? `&car=${car}` : ''}`, { waitUntil: 'load', timeout: 120_000 })
  await page.waitForFunction(() => window.__oth?.ready && window.__oth.coop, { timeout: 180_000, polling: 250 })
  return page
}
const A = await open(accts[0], process.env.CAR_A), B = await open(accts[1], process.env.CAR_B), C = await open(accts[2])
await sleep(6000)
const sid = async (p) => p.evaluate(() => window.__oth.coop.session.me.sid)
const sA = await sid(A), sB = await sid(B), sC = await sid(C)
const front = (p) => p.bringToFront()
const wait = async (p, f, arg, ms = 12000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await p.evaluate(f, arg)) return true; await sleep(150) } return false }
const shoot = async (p, name) => { await front(p); await sleep(250); await p.screenshot({ path: `${out}/${name}.png` }) }
const key = async (p, code, holdMs = 60) => { await p.keyboard.down(code); await sleep(holdMs); await p.keyboard.up(code) }
// (a player's rope as page p has it: its own winch's, or the session's word of another's)
const ropeOf = (p, who) => p.evaluate((who) => { const o = window.__oth, S = o.coop.session; if (who === S.me.sid) { const w = o.winch; return { state: w.state === 'hooked' ? 'hooked' : 'none', len: +w.len.toFixed(2), reel: w.reel, to: w.hooked?.to ?? 0, point: w.hooked?.point ?? 0 } } const r = S.remotes.get(who)?.rope; return r ? { state: r.state, len: +r.len.toFixed(2), reel: r.reel, to: r.to, point: r.point } : { state: 'none' } }, who)
const drawn = (p) => p.evaluate(() => { const w = window.__oth.winch; return { lines: w.lines.filter((l) => l.mesh.visible).length, hooks: w.hooks.filter((m) => m.visible).length } })
const me = (p) => p.evaluate(() => { const c = window.__oth.car; return { x: c.pos.x, y: c.pos.y, z: c.pos.z, kmh: c.speedKmh } })
// (the car put at s + k m along the line's heading, facing along it — forward is −z turned by the heading)
const put = (p, s, k) => p.evaluate((s, k) => { const o = window.__oth, x = s.x + s.dx * k, z = s.z + s.dz * k; o.car.physics.follow(x, z); o.car.placeAt(x, z, Math.atan2(-s.dx, -s.dz)) }, s, k)
// (the pointer put on a player's car as page p sees it, and what it says)
const aimAt = async (p, who) => {
  await front(p)
  if (!(await p.evaluate(() => window.__oth.winch.aiming))) { await key(p, 'KeyE'); await sleep(350) }
  const s = await p.evaluate((who) => { const o = window.__oth, c = o.coop.remotes.towCar(who), q = c.root.position, cam = o.camera, M = cam.matrixWorldInverse.elements, P = cam.projectionMatrix.elements
    const x = q.x, y = q.y + 0.8, z = q.z, vx = M[0] * x + M[4] * y + M[8] * z + M[12], vy = M[1] * x + M[5] * y + M[9] * z + M[13], vz = M[2] * x + M[6] * y + M[10] * z + M[14], w = -vz
    return { x: (P[0] * vx + P[8] * vz) / w * 0.5 * innerWidth + innerWidth / 2, y: -(P[5] * vy + P[9] * vz) / w * 0.5 * innerHeight + innerHeight / 2 } }, who)
  await p.mouse.move(s.x, s.y, { steps: 5 })
  await sleep(450)
  return { at: s, pointed: await p.evaluate(() => window.__oth.winch.pointed), label: await p.evaluate(() => document.querySelector('.oth-winch-aim span').textContent) }
}
const click = async (p) => { await p.mouse.down(); await sleep(40); await p.mouse.up() }

let aim
// A PLACE: 120 m of straight, level, open ground (no tree within 7 m of it, no water — and no wetland: 2026-12-12)
const line = await A.evaluate(() => {
  const o = window.__oth, m = o.world.map, T = o.world.trees, d = T.data, c = o.car.pos
  // (the whole map, not the valley's box alone — 2026-12-12: the box's flat open ground is its wetlands now)
  for (let r = 60; r < 6000; r += 40) for (let a = 0; a < 6.28; a += 0.35) {
    const x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r
    if (Math.abs(x) > 5600 || Math.abs(z) > 5600) continue
    for (let h = 0; h < 4; h++) {
      const dx = Math.sin(h * 0.785), dz = Math.cos(h * 0.785), y0 = m.height(x, z)
      let good = true
      for (let k = -10; k <= 120 && good; k += 5) { const px = x + dx * k, pz = z + dz * k; good = Math.abs(m.height(px, pz) - y0) < 1.6 && m.waterAt(px, pz) === null && m.mudAt(px, pz) < 0.05 && Math.abs(m.height(px + dz * 3, pz - dx * 3) - m.height(px - dz * 3, pz + dx * 3)) < 0.7 }
      if (!good) continue
      for (let i = 0; i < T.count && good; i++) { const tx = d[i * 8] - x, tz = d[i * 8 + 2] - z, k = tx * dx + tz * dz; if (k > -16 && k < 126 && Math.abs(tx * dz - tz * dx) < 7) good = false }
      if (good) return { x, z, dx, dz }
    }
  }
  return null
})
if (!line) { console.log('no straight open ground found'); for (const b of browsers) await b.close(); process.exit(1) }
console.log(`  the line from (${line.x.toFixed(0)}, ${line.z.toFixed(0)}) along (${line.dx.toFixed(2)}, ${line.dz.toFixed(2)})`)
await put(A, line, 9); await put(B, line, 0); await put(C, line, -9)
await sleep(4000)

if (process.env.ONLY !== 'hill') {
// 1. B behind A: E, the pointer on A's car, a click
aim = await aimAt(B, sA)
check(aim.pointed?.ok && /Asha's car — rear/.test(aim.pointed.what), `B behind A, the pointer on A's car: "${aim.label}"`)
await shoot(B, '1-B-aims-at-A')
await click(B)
check(await wait(B, () => window.__oth.winch.state === 'hooked', null, 4000), 'a click: B is hooked on')
await sleep(1800)
for (const [n, p] of [['A', A], ['C', C]]) { const r = await ropeOf(p, sB); check(r.state === 'hooked' && r.to === sA && r.point === 2, `${n} sees B's hook on A's car, the rear hitch (${JSON.stringify(r)})`) }
check((await drawn(A)).lines >= 1, `A draws B's line (${JSON.stringify(await drawn(A))})`)
await shoot(B, '1b-B-hooked')
await shoot(A, '1c-A-sees-it')
// 2. C behind them both: the rear hitch is taken
aim = await aimAt(C, sA)
check(!aim.pointed || !/Asha's car — rear/.test(aim.pointed.what), `C on A's car: the rear hitch is taken — not offered ("${aim.label}")`)
await key(C, 'KeyE'); await sleep(200)
check(!(await C.evaluate(() => window.__oth.winch.aiming)), 'C puts the pointer away (E)')
const refused = await C.evaluate(async (sA) => { const S = window.__oth.coop.session; try { await S.ask({ t: 'rope', state: 'hooked', to: sA, point: 2, len: 5, reel: false, x: 0, y: 0, z: 0 }); return 'accepted' } catch (e) { return e.message } }, sA)
check(/taken/i.test(refused), `the server refuses a second hook on one point ("${refused}")`)

// 3. THE TOW: A drives off, B hands off
const b0 = await me(B), a0 = await me(A)
await front(A)
await A.keyboard.down('KeyW')
const gaps = []
let bTop = 0
const trace = []
for (let i = 0; i < 16; i++) { await sleep(500); const a = await me(A), bb = await me(B); gaps.push(Math.hypot(a.x - bb.x, a.z - bb.z)); bTop = Math.max(bTop, bb.kmh); trace.push(`${a.kmh.toFixed(0)}/${bb.kmh.toFixed(0)}/${gaps[i].toFixed(1)}/${(await B.evaluate(() => window.__oth.winch.tension / 1000)).toFixed(0)}kN`); if (i === 8) await A.screenshot({ path: `${out}/3-A-towing.png` }) }
console.log('  A km/h / B km/h / gap m / B\'s tension:', trace.join('  '))
await A.keyboard.up('KeyW')
await B.screenshot({ path: `${out}/3b-B-towed.png` })
await A.keyboard.down('KeyS'); await sleep(1500); await A.keyboard.up('KeyS')
await sleep(3000)
const a1 = await me(A), b1 = await me(B)
const aRun = Math.hypot(a1.x - a0.x, a1.z - a0.z), bRun = Math.hypot(b1.x - b0.x, b1.z - b0.z)
check(aRun > 25 && bRun > aRun - 12, `A drove ${aRun.toFixed(0)} m; B, hands off, was towed ${bRun.toFixed(0)} m behind (top ${bTop.toFixed(0)} km/h; the gap ${Math.min(...gaps).toFixed(1)}–${Math.max(...gaps).toFixed(1)} m)`)
const seenB = await A.evaluate((sB) => { const p = window.__oth.coop.remotes.towCar(sB).root.position; return { x: p.x, z: p.z } }, sB)
check(Math.hypot(seenB.x - b1.x, seenB.z - b1.z) < 1.5, `A sees B's car where B has it (${Math.hypot(seenB.x - b1.x, seenB.z - b1.z).toFixed(2)} m off)`)
// B winches in: drawn together
const g0 = Math.hypot(a1.x - b1.x, a1.z - b1.z)
await front(B)
await key(B, 'KeyE')
await sleep(300)
check((await ropeOf(B, sB)).reel, 'B: E — winching in')
await wait(B, () => !window.__oth.winch.reel, null, 25000)
const a2 = await me(A), b2 = await me(B), g1 = Math.hypot(a2.x - b2.x, a2.z - b2.z)
check(g1 < g0 - 0.5 || g1 < 7.2, `the winch drew the cars together: ${g0.toFixed(1)} → ${g1.toFixed(1)} m apart (the line ${(await ropeOf(B, sB)).len} m)`)
await shoot(B, '3c-B-winched-in')
// B holds E: unhooked everywhere
await key(B, 'KeyE', 800)
await sleep(1500)
check((await ropeOf(B, sB)).state === 'none', 'B holds E: unhooked')
for (const [n, p] of [['A', A], ['C', C]]) check((await ropeOf(p, sB)).state === 'none', `${n} sees B's line gone`)

// 4. TO A GARAGE: the line across the apron through its circle
const shop = await A.evaluate(() => { const o = window.__oth, c = o.car.pos; let best = null
  for (const s of o.shops.list) { const d = Math.hypot(s.mark.x - c.x, s.mark.z - c.z); if (!best || d < best.d) best = { d, id: s.l.id, x: s.mark.x, z: s.mark.z, rot: s.l.rot } }
  return best })
// (along the shop's front: across the way out of its door)
const gl = { x: shop.x, z: shop.z, dx: Math.cos(shop.rot), dz: -Math.sin(shop.rot) }
await put(A, gl, -4.5); await put(B, gl, -13); await put(C, gl, -40)
await sleep(4000)
aim = await aimAt(B, sA)
await click(B)
check(await wait(B, () => window.__oth.winch.state === 'hooked', null, 4000), `by the ${shop.id} garage: B hooked onto A again ("${aim.label}")`)
await sleep(1500)
await shoot(A, '4-before-the-circle')
await front(A)
// (slowly: taps of the throttle)
let aIn = false, bIn = false
for (let i = 0; i < 60 && !bIn; i++) {
  if ((await me(A)).kmh < 9) { await A.keyboard.down('KeyW'); await sleep(260); await A.keyboard.up('KeyW') } else await sleep(260)
  aIn = aIn || !!(await A.evaluate(() => window.__oth.garage)); bIn = !!(await B.evaluate(() => window.__oth.garage))
}
check(!aIn, 'A drove over the circle towing: the garage did not open for A')
check(bIn, `B was towed onto the circle: the garage opened for B (${JSON.stringify(await B.evaluate(() => window.__oth.garage))})`)
await sleep(2500)
check((await ropeOf(B, sB)).state === 'none' && (await ropeOf(A, sB)).state === 'none', 'the line let go as B went in')
check(!(await A.evaluate(() => window.__oth.winch.towing)), 'A is towing no one now')
await shoot(B, '4b-B-in-the-garage')
await front(B); await wait(B, () => !!window.__oth.garageUi, null, 15000); await sleep(1500); await B.keyboard.press('Escape')
await wait(B, () => !window.__oth.garage, null, 20000)
await sleep(1500)
}
// 5. UP A HILL: a steep, straight, open slope — B alone, then on the line of A, fully upgraded
const hill = await A.evaluate((c) => {
  const o = window.__oth, m = o.world.map, T = o.world.trees, d = T.data
  let best = null
  for (let r = 0; r < 4000 && !best; r += 30) for (let a = 0; a < 6.28 && !best; a += 0.15) {
    const x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r
    if (!m.inBox(x, z)) continue
    // (up the fall line from here)
    const gx = m.height(x + 3, z) - m.height(x - 3, z), gz = m.height(x, z + 3) - m.height(x, z - 3), g = Math.hypot(gx, gz) / 6
    if (g < 0.24 || g > 0.5) continue
    const dx = gx / (g * 6), dz = gz / (g * 6)
    let good = true
    for (let k = -14; k <= 56 && good; k += 4) { const px = x + dx * k, pz = z + dz * k, s = (m.height(px + dx * 2, pz + dz * 2) - m.height(px - dx * 2, pz - dz * 2)) / 4; good = (k < 0 ? s > -0.05 && s < 0.5 : s > 0.2 && s < 0.5) && m.waterAt(px, pz) === null && Math.abs(m.height(px + dz * 3, pz - dx * 3) - m.height(px - dz * 3, pz + dx * 3)) < 1.2 }
    if (!good) continue
    for (let i = 0; i < T.count && good; i++) { const tx = d[i * 8] - x, tz = d[i * 8 + 2] - z, k = tx * dx + tz * dz; if (k > -20 && k < 62 && Math.abs(tx * dz - tz * dx) < 5) good = false }
    if (good) best = { x, z, dx, dz, grade: g }
  }
  return best
}, (([x, z]) => ({ x, z }))((process.env.HILL || '-235,-1781').split(',').map(Number)))
if (!hill) console.log('  (no steep open slope found — the hill not tried)')
else {
  console.log(`  the hill at (${hill.x.toFixed(0)}, ${hill.z.toFixed(0)}): ${(Math.atan(hill.grade) * 57.3).toFixed(0)}°`)
  // (every car whole and full before the climbs — the flat tow ends wherever its line does: 2026-12-12, out in the outland at
  //  48 km/h, A met something past its end and climbed at a quarter of its pull)
  for (const [n, p] of [['A', A], ['B', B], ['C', C]]) console.log(`  ${n} before the hill:`, await p.evaluate(() => { const o = window.__oth, d = o.car.damage, s = { engine: +d.engine.toFixed(2), wrecked: d.wrecked, fuel: +(o.car.fuel ?? 1).toFixed(2) }; d.repair(); if (o.car.fuel !== undefined) o.car.fuel = 1; return JSON.stringify(s) }))
  const climb = async (towed, gasB) => {
    await put(C, hill, -60)
    await put(B, hill, 0)
    if (towed) await put(A, hill, 9); else await put(A, { ...hill, x: hill.x + hill.dz * 30, z: hill.z - hill.dx * 30 }, 0)
    await sleep(3500)
    if (towed) { const aim = await aimAt(B, sA); await click(B); if (!(await wait(B, () => window.__oth.winch.state === 'hooked', null, 4000))) console.log('  (not hooked:', JSON.stringify(aim), ')'); await sleep(800) }
    const b0 = await me(B)
    if (towed) await A.keyboard.down('KeyW')
    if (gasB) await B.keyboard.down('KeyW')
    const tr = []
    for (let i = 0; i < 9; i++) { await sleep(1000); const a = await me(A), bb = await me(B); tr.push(`${a.kmh.toFixed(0)}/${bb.kmh.toFixed(0)}/${Math.hypot(a.x - bb.x, a.z - bb.z).toFixed(1)}/${(await B.evaluate(() => window.__oth.winch.tension / 1000)).toFixed(0)}kN/${(await A.evaluate(() => window.__oth.winch.felt / 1000)).toFixed(0)}kN/${await B.evaluate(() => { const d = window.__oth.car.sim.drivetrain; return d ? `${d.selector} brake ${d.brake.toFixed(1)}` : '?' })}`) }
    if (towed) console.log(`  ${gasB ? 'both' : 'towed'} — A km/h / B km/h / gap / the tension in B's game / in A's / B's gear:`, tr.join('  '))
    const b1 = await me(B)
    if (towed) await A.keyboard.up('KeyW')
    if (gasB) await B.keyboard.up('KeyW')
    if (towed) await shoot(A, `5-hill-${gasB ? 'both' : 'towed'}`)
    await sleep(500)
    if (towed) { await front(B); await key(B, 'KeyE', 800); await sleep(600) }
    return { run: (b1.x - b0.x) * hill.dx + (b1.z - b0.z) * hill.dz, up: b1.y - b0.y }
  }
  const alone = await climb(false, true)
  // (A by itself from where it will tow from: what it has to spare)
  const soloA = async (what) => { await put(A, hill, 9); await sleep(3000); const a0 = await me(A); await front(A); await A.keyboard.down('KeyW'); const tr = []; for (let i = 0; i < 6; i++) { await sleep(1000); tr.push((await me(A)).kmh.toFixed(0)) } await A.keyboard.up('KeyW'); const a1 = await me(A); console.log(`  A alone, ${what}: ${((a1.x - a0.x) * hill.dx + (a1.z - a0.z) * hill.dz).toFixed(1)} m in 6 s (km/h each second: ${tr.join(' ')})`); await sleep(500) }
  // (A fully upgraded: every part at its top level — the garage's)
  const peak = await A.evaluate(() => { const o = window.__oth, was = o.car.sim.drivetrain?.R?.power?.peakPower; o.journal.upgrades = { ...(o.journal.upgrades ?? {}), [o.car.id]: { engine: [9, 9], gearbox: [9, 9], suspension: [9, 9], tyres: [9, 9], brakes: [9, 9], utility: [9, 9], armour: [9, 9] } }; o.car.retune(); return [was, o.car.sim.drivetrain?.R?.power?.peakPower] })
  console.log(`  A fully upgraded: ${peak[0]} → ${peak[1]} kW`)
  await sleep(1500)
  const dead = await climb(true, false), both = await climb(true, true)
  await soloA('fully upgraded')
  console.log(`  9 s up the hill — B alone: ${alone.run.toFixed(1)} m (${alone.up.toFixed(1)} m up); B hands off on A's line: ${dead.run.toFixed(1)} m (${dead.up.toFixed(1)} m up); B driving on A's line: ${both.run.toFixed(1)} m (${both.up.toFixed(1)} m up)`)
  check(dead.up > 3, `a fully upgraded car pulls another UP THE HILL with its driver's hands off: ${dead.up.toFixed(1)} m up in 9 s`)
  check(both.run > alone.run, `…and helps one that is driving: ${both.run.toFixed(1)} m against ${alone.run.toFixed(1)} m alone`)
}
check(errs.length === 0, `no page errors (${errs.length}${errs.length ? ': ' + errs[0] : ''})`)
for (const b of browsers) await b.close()
console.log(ok ? 'ALL PASS' : 'SOME FAILED')
process.exit(ok ? 0 : 1)
