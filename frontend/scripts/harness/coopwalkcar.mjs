// coopwalkcar.mjs [outDir] — ON FOOT INTO ANOTHER PLAYER'S CAR, IN CO-OP (2026-12-06 — the user: "fixed for all cars and
// all colliders … in all co-op and solo and companion as well?"). Two players in one room, each car parked; each gets
// out and walks SQUARE into the other's car — as their own screen has it (Remotes: a kinematic body of carSolid, the
// walkers meeting its inner blocks and wheel boxes, never its triangles):
//   - he stops at its side (his centre ~his radius, 0.3 m, off the panel), not inside it, not through it
//   - what it costs: the frames (rAF gaps) and the walkers' controller (computeColliderMovement, ms a frame), walking in
//     the open against pressed to the car
//   - and then into its wheel (the box over the tyre)
// Needs the server (cd backend && cargo run --release) and the dev server.   env: PORT (5200)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const dir = process.argv[2] || 'vg/coopwalkcar'
fs.mkdirSync(dir, { recursive: true })
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const BASE = `http://localhost:${process.env.PORT || 5200}`
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (c, w) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${w}`); if (!c) ok = false; return c }
const api = async (method, path, body, token) => { const r = await fetch(BASE + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined }); const j = await r.json().catch(() => null); if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${JSON.stringify(j)}`); return j }
const browsers = [], errs = []
const direct = async (acct, id, who) => {
  const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 240000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--window-size=960,540', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-frame-rate-limit', '--disable-gpu-vsync'], defaultViewport: { width: 960, height: 540 } })
  browsers.push(b)
  const p = await b.newPage()
  p.on('pageerror', (e) => { if (!/AudioContext/.test(e.message)) errs.push(`[${who}] ${e.message}`) })
  await p.evaluateOnNewDocument((a) => localStorage.setItem('overhill.player.v1', JSON.stringify(a)), acct)
  await p.goto(`${BASE}/?coop=${id}&tier=low&save=0&hour=14&sound=0&tips=0&tour=0&solorace=0`, { waitUntil: 'load' })
  await p.waitForFunction(() => window.__oth?.ready && window.__oth.coop && !window.__oth.coop.session.closed, { timeout: 240000, polling: 500 })
  await sleep(2500)
  // (the frames' gaps and the controller's time, from now: read by `take`)
  await p.evaluate(() => {
    window.__gaps = []; window.__cc = 0
    let t0 = performance.now(); const f = (t) => { window.__gaps.push(t - t0); t0 = t; requestAnimationFrame(f) }; requestAnimationFrame(f)
    const P = window.__oth.physics.pw.R.KinematicCharacterController.prototype, was = P.computeColliderMovement
    P.computeColliderMovement = function (...a) { const s = performance.now(); try { return was.apply(this, a) } finally { window.__cc += performance.now() - s } }
  })
  return p
}
const take = async (p, ms) => {
  await p.evaluate(() => { window.__gaps.length = 0; window.__cc = 0 })
  await sleep(ms)
  const { g, cc } = await p.evaluate(() => ({ g: window.__gaps.slice(1), cc: window.__cc }))
  g.sort((a, b) => a - b)
  return { n: g.length, p50: +g[g.length >> 1].toFixed(1), p95: +g[Math.floor(g.length * 0.95)].toFixed(1), cc: +(cc / g.length).toFixed(3) }
}
const asha = await api('POST', '/v1/players', { name: 'Asha' }), ravi = await api('POST', '/v1/players', { name: 'Ravi' })
const W = await api('POST', '/v1/worlds', { name: 'Walk test', visibility: 'invite' }, asha.token)
await api('POST', '/v1/worlds/join', { code: W.code }, ravi.token)
const A = await direct(asha, W.id, 'Asha'), R = await direct(ravi, W.id, 'Ravi')
const sid = { A: await A.evaluate(() => window.__oth.coop.session.me.sid), R: await R.evaluate(() => window.__oth.coop.session.me.sid) }
// (both cars out of the bays — 4.5 m apart, by the lake, the tower and the camp — onto open grass 40 m inland, 25 m
//  apart: what's met is the other's car alone)
// (two spots on FLAT, CLEAR ground near the bays — no more than 0.5 m of rise within 7 m, no water within 12, nothing solid within 9 m —
//  25 m or more apart: walking in, nothing but the car is met)
// (2026-12-11: a room starts on the ridge's knoll since 2026-12-09 — rock, no flat ground near: both cars to the bays
//  first, as players driving down would be, and the physics' circle with them; start.ts's frame)
{
  const CAR = { x: -438.3, z: -1261.8, h: -1.919 }, F = [-Math.sin(CAR.h), -Math.cos(CAR.h)], RR = [-F[1], F[0]]
  for (const [P, k] of [[A, 36], [R, 45]]) {
    const b = { x: CAR.x + F[0] * k + RR[0] * 8, z: CAR.z + F[1] * k + RR[1] * 8, h: CAR.h + Math.PI / 2 }
    await P.evaluate((b) => { const o = window.__oth; o.car.physics.follow(b.x, b.z); o.car.sim.place(b.x, o.height(b.x, b.z) + 0.6, b.z, b.h) }, b)
  }
  await sleep(6000)
}
const spots = await A.evaluate(async () => {
  const o = window.__oth, pw = o.physics.pw, R = pw.R, PW = await import('/src/physics/PhysicsWorld.ts'), G = PW.Groups, c = o.car.pos
  const box = new R.Cuboid(9, 2, 9), solid = PW.group(0xffff, G.Static | G.StaticMesh | G.Place)
  const ok = (x, z) => {
    const y = o.height(x, z); let lo = y, hi = y
    for (let a = 0; a < 8; a++) for (const r of [3.5, 7]) { const h = o.height(x + Math.cos(a * Math.PI / 4) * r, z + Math.sin(a * Math.PI / 4) * r); lo = Math.min(lo, h); hi = Math.max(hi, h) }
    if (hi - lo > 0.5) return false
    for (let a = 0; a < 8; a++) if (o.map.waterAt(x + Math.cos(a * Math.PI / 4) * 12, z + Math.sin(a * Math.PI / 4) * 12) !== null) return false
    if (o.map.waterAt(x, z) !== null) return false
    let hit = false
    pw.world.intersectionsWithShape({ x, y: y + 2, z }, { x: 0, y: 0, z: 0, w: 1 }, box, (col) => { if (col.parent()?.handle !== o.car.sim.body.handle) { hit = true; return false } return true }, undefined, solid)
    return !hit
  }
  const out = []
  for (let r = 30; r < 140 && out.length < 2; r += 6) for (let k = 0; k < 36 && out.length < 2; k++) {
    const x = c.x + Math.cos(k * Math.PI / 18) * r, z = c.z + Math.sin(k * Math.PI / 18) * r
    if (out.every((p) => Math.hypot(p.x - x, p.z - z) > 25) && ok(x, z)) out.push({ x, z })
  }
  return out
})
check(spots.length === 2, `two flat, clear spots found (${JSON.stringify(spots.map((p) => [Math.round(p.x), Math.round(p.z)]))})`)
for (const [P, k] of [[A, 0], [R, 1]]) await P.evaluate((p) => { const o = window.__oth; o.car.physics.follow(p.x, p.z); o.car.sim.place(p.x, o.height(p.x, p.z) + 0.6, p.z, 0.4) }, spots[k])
await sleep(5000)
for (const P of [A, R]) { await P.evaluate(() => window.__oth.foot()); await P.waitForFunction(() => window.__oth.onFoot, { timeout: 20000 }) }
await sleep(3000)
/** The other's car as P sees it: its centre (its model's middle), its right (+x) and forward, the side's half width. */
const theirs = (P, other) => P.evaluate((other) => {
  const av = window.__oth.coop.remotes.avatars.get(other), c = av?.car, m = c?.model
  if (!c || !m) return null
  const r = c.root, q = r.quaternion, rx = 1 - 2 * (q.y * q.y + q.z * q.z), rz = 2 * (q.x * q.z - q.w * q.y), fx = 2 * (q.x * q.z + q.w * q.y), fz = 1 - 2 * (q.x * q.x + q.y * q.y)
  const mid = (m.front + m.rear) / 2
  let sideR = 0, sideL = 0; for (let i = 0; i < m.mesh.length; i += 3) { const y = m.mesh[i + 1] - m.bottom, z = m.mesh[i + 2]; if (y > 0.3 && y < 1.5 && Math.abs(z - mid) < 0.3) { sideR = Math.max(sideR, m.mesh[i]); sideL = Math.max(sideL, -m.mesh[i]) } }
  // (the side away from our own car — parked in the next bay: 4 m off the other side is inside it)
  const cx = r.position.x + fx * mid, cz = r.position.z + fz * mid, own = window.__oth.car.pos
  const left = (own.x - cx) * rx + (own.z - cz) * rz > 0
  return { id: c.id, x: cx, z: cz, rx: left ? -rx : rx, rz: left ? -rz : rz, fx, fz, side: left ? sideL : sideR, left, wheel: m.wheelPos[0][2], solid: !!av.solidCar }
}, other)
/** Walk P toward `to` for `ms` (keys: W; he goes where the camera looks, which trails his heading — so the heading is
 *  turned by how far his last 100 ms strayed from the way to it). */
const walk = async (P, ms, to, again = false) => {
  if (!again) { await P.evaluate(() => { window.__wk = null }); await P.keyboard.down('KeyW') }
  for (let t = 0; t < ms; t += 100) {
    await sleep(100)
    await P.evaluate((to) => {
      const o = window.__oth, h = o.hero, p = h.pos, want = Math.atan2(to.z - p.z, to.x - p.x), w = (window.__wk ??= { x: p.x, z: p.z, off: 0 })
      const mx = p.x - w.x, mz = p.z - w.z
      // (learnt only while he walks free — at pace, within 50° of the way: pressed to the car he slides along it, and
      //  that slide is not the camera's lag)
      if (mx * mx + mz * mz > 0.0625) { let e = Math.atan2(mz, mx) - w.want; e = Math.atan2(Math.sin(e), Math.cos(e)); if (Math.abs(e) < 0.87) w.off += 0.5 * e }
      w.x = p.x; w.z = p.z; w.want = want
      const a = want - w.off
      h.heading = Math.atan2(-Math.cos(a), -Math.sin(a)); o.footCam()
      if (window.__dbg) window.__dbg.push(`want ${(want * 57.3).toFixed(0)}° moved ${mx * mx + mz * mz > 0.01 ? (Math.atan2(mz, mx) * 57.3).toFixed(0) + '°' : '—'} off ${(w.off * 57.3).toFixed(0)}° at ${p.x.toFixed(1)},${p.z.toFixed(1)}`)
    }, to)
  }
}
const stop = async (P) => { await P.keyboard.up('KeyW'); await sleep(300) }
for (const [who, P, other] of [['Ravi', R, sid.A], ['Asha', A, sid.R]]) {
  const c = await theirs(P, other)
  if (!check(!!c, `${who} sees the other's car (${c?.id}; its body in the physics: ${c?.solid}; walked into its ${c?.left ? 'left' : 'right'})`)) continue
  for (const [part, along] of [['side', 0], ['wheel', c.wheel - 0]]) {
    // (4 m off its right side, at its middle — or its front wheel — walked in square: toward that point of it)
    const tx = c.x + c.fx * along, tz = c.z + c.fz * along
    const setDown = async (k, face) => {
      // (the walker's steering learnt afresh: what it had learnt took the set-down itself for a step, and steered him off)
      await P.evaluate((s) => { delete window.__wk; const o = window.__oth; o.hero.appear(s.x, s.z, Math.atan2(-(s.fx - s.x), -(s.fz - s.z))); o.footCam() }, { x: tx + c.rx * (c.side + k), z: tz + c.rz * (c.side + k), fx: face.x, fz: face.z })
      await sleep(1000)
    }
    // the open (the baseline): set down 20 m off it, walking away from it
    let open = null
    if (part === 'side') {
      const far = { x: tx + c.rx * 60, z: tz + c.rz * 60 }
      await setDown(20, far)
      await walk(P, 600, far)
      open = await take(P, 2000)
      await stop(P)
    }
    // then set down 4 m off it, facing it, and walked in
    await setDown(4, { x: tx, z: tz })
    if (process.env.DBG) await P.evaluate(() => { window.__dbg = [] })
    await walk(P, 3500, { x: tx, z: tz })
    // (still steered while the frames are taken — 2026-12-11: left alone with W held, pressed to the car, the camera
    //  swung and he walked where it looked: 8–10 m off along it by the time he was measured — the harness, not the game)
    const [held] = await Promise.all([take(P, 2500), walk(P, 2500, { x: tx, z: tz }, true)])
    if (process.env.DBG) console.log((await P.evaluate(() => window.__dbg.splice(0))).slice(0, 14).join(String.fromCharCode(10)))
    // (DBG: what stands within 1 m of him where he stopped — each body's kind, where, and whether it's the other's car's solid)
    if (process.env.DBG) console.log('   touching:', JSON.stringify(await P.evaluate((other) => {
      const o = window.__oth, pw = o.physics.pw, R = pw.R, h = o.hero.pos, out = [], av = o.coop.remotes.avatars.get(other)
      const mine = new Set([o.car.sim?.body.handle])
      pw.world.intersectionsWithShape({ x: h.x, y: h.y + 0.9, z: h.z }, { x: 0, y: 0, z: 0, w: 1 }, new R.Ball(1.0), (col) => {
        const b = col.parent(), t = b?.translation()
        out.push({ type: b ? b.bodyType() : null, at: t ? [+t.x.toFixed(1), +t.y.toFixed(1), +t.z.toFixed(1)] : null, theirCar: b?.handle === av?.solidCar?.body.handle, theirMe: b?.handle === av?.solidMe?.body.handle, ours: mine.has(b?.handle), groups: col.collisionGroups().toString(16) })
        return true
      })
      const cr = av?.car?.root.position
      return { hero: [+h.x.toFixed(1), +h.y.toFixed(1), +h.z.toFixed(1)], theirDrawn: cr ? [+cr.x.toFixed(1), +cr.z.toFixed(1)] : null, theirSolid: av?.solidCar ? (({ x, z }) => [+x.toFixed(1), +z.toFixed(1)])(av.solidCar.body.translation()) : null, out }
    }, other)))
    await stop(P)
    const at = await P.evaluate((c) => { const h = window.__oth.hero.pos, dx = h.x - c.tx, dz = h.z - c.tz; return { out: dx * c.rx + dz * c.rz, along: dx * c.fx + dz * c.fz } }, { ...c, tx, tz })
    const off = at.out - c.side
    if (part === 'side') await P.screenshot({ path: `${dir}/${who}_side.png` })
    console.log(`${who} into the ${c.id}'s ${part}: his centre ${off.toFixed(2)} m off its side (${at.along.toFixed(2)} m along it); frames p95 ${held.p95} ms, the controller ${held.cc} ms a frame${open ? ` — in the open p95 ${open.p95}, ${open.cc}` : ''}`)
    check(off > (part === 'wheel' ? -0.1 : 0.15) && off < 0.7, `${who} stopped at its ${part}, not in it or through it (${off.toFixed(2)} m)`)
    if (open) check(held.p95 <= open.p95 * 1.5 + 1.5 && held.cc < 0.6, `${who} against it costs no more than the open (p95 ${held.p95} vs ${open.p95}; controller ${held.cc} ms)`)
  }
}
check(errs.length === 0, errs.length ? `errors: ${errs.slice(0, 3).join(' | ')}` : 'no page errors')
for (const b of browsers) await b.close()
console.log(ok ? 'ALL PASS' : 'SOME FAILED')
process.exit(ok ? 0 : 1)
