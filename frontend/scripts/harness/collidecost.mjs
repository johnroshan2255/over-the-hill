// collidecost.mjs [outDir] — WHAT TOUCHING COSTS (2026-12-06 — the user's video: 143 fps down to 10–50 while on foot
// against the parked car; "this can happen with all kinds of colliders, even two cars colliding — check all, fix all").
// Each case held for a few seconds, uncapped, and measured: the frame (rAF gaps), the physics' steps (Rapier's
// world.step, ms a frame) and the walkers' character controller (computeColliderMovement, ms a frame):
//   open       walking in the open, nothing touched (the baseline)
//   walk·car   walking INTO the parked car's side, the companion following
//   car·solid  driving into a car as the companion's and another player's are in the physics (Vehicle.carSolid — a
//              kinematic body: its triangles and its inner sections), held against it
//   car·car    (information only — never in play: one moving car a game) a second MOVING car pushed
//   drive      driving in the open (the baseline of the cases in a car)
//   car·rock   driving into the biggest rock near, held against it
//   car·tree   driving into a tree, held against it
//   walk·rock  walking into that rock
//   walk·tree  walking into that tree
//   walk·mesh  walking into the nearest static mesh (a building's walls, a ruin, a kit piece)
// FAIL: a case's frame p95 over its baseline's ×1.5 + 1.5 ms (on foot the open, in a car the drive), or its physics +
// controller over 2 ms a frame (or twice the baseline's, if more — a slowed CPU).
// (needs a dev server — PORT, 5200 — ?save=0)   env: TIER (high), CPU (×N slower), ONLY (cases, a comma between),
//   EXTRA (more of the address: carmesh=exact — the A/B, the render mesh as the car's collider)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const dir = process.argv[2] || 'vg/collidecost'
fs.mkdirSync(dir, { recursive: true })
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (c, w) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${w}`); if (!c) ok = false; return c }
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 600000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--mute-audio', '--window-size=1280,720', '--disable-background-timer-throttling', '--disable-frame-rate-limit', '--disable-gpu-vsync'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
const errs = []
p.on('pageerror', (e) => errs.push(e.message))
const cdp = await p.createCDPSession()
await p.goto(`http://localhost:${process.env.PORT || 5200}/?tier=${process.env.TIER || 'high'}&hour=12&weather=clear&sound=0&save=0&tips=0&tour=0&solorace=0${process.env.EXTRA ? '&' + process.env.EXTRA : ''}`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready, { timeout: 240000, polling: 500 })
await sleep(3000)
if (+process.env.CPU > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: +process.env.CPU })
// the meters: frame gaps; Rapier's step; the controller's movement (every walker's)
await p.evaluate(() => {
  const o = window.__oth, w = o.physics.pw.world
  window.__m = { gaps: [], step: 0, cc: 0, frames: 0 }
  const M = window.__m
  let t0 = performance.now()
  const f = (t) => { M.gaps.push(t - t0); t0 = t; M.frames++; requestAnimationFrame(f) }
  requestAnimationFrame(f)
  for (const k of ['step']) { const fn = w[k].bind(w); w[k] = (...a) => { const s = performance.now(); try { return fn(...a) } finally { M.step += performance.now() - s } } }
  const proto = o.physics.pw.R.KinematicCharacterController.prototype, cm = proto.computeColliderMovement
  proto.computeColliderMovement = function (...a) { const s = performance.now(); try { return cm.apply(this, a) } finally { M.cc += performance.now() - s } }
})
const take = async (ms) => {
  await p.evaluate(() => { const M = window.__m; M.gaps.length = 0; M.step = M.cc = 0; M.frames = 0 })
  await sleep(ms)
  const r = await p.evaluate(() => { const M = window.__m; return { g: M.gaps.slice(1), step: M.step / M.frames, cc: M.cc / M.frames } })
  const g = r.g.sort((a, b) => a - b)
  return { fps: +(1000 / (g.reduce((a, b) => a + b, 0) / g.length)).toFixed(0), p50: +g[g.length >> 1].toFixed(1), p95: +g[Math.floor(g.length * 0.95)].toFixed(1), max: +g[g.length - 1].toFixed(0), step: +r.step.toFixed(2), cc: +r.cc.toFixed(2) }
}
const res = {}
const only = process.env.ONLY
const want = (k) => !only || only.split(',').includes(k)
// helpers
const setHead = (x, z) => p.evaluate((x, z) => { const o = window.__oth, h = o.hero; h.heading = Math.atan2(-(x - h.pos.x), -(z - h.pos.z)); o.footCam() }, x, z)
const heroAt = (x, z, faceX, faceZ) => p.evaluate((x, z, fx, fz) => { const o = window.__oth, h = o.hero; o.physics.follow(x, z); h.appear(x, z, Math.atan2(-(fx - x), -(fz - z))); o.footCam() }, x, z, faceX, faceZ)
const carAt = (x, z, faceX, faceZ) => p.evaluate((x, z, fx, fz) => { const o = window.__oth, c = o.car; c.physics.follow(x, z); c.sim.place(x, o.height(x, z) + 0.6, z, Math.atan2(-(fx - x), -(fz - z))) }, x, z, faceX, faceZ)
const pushHeroInto = async (x, z, label) => {
  await p.keyboard.down('KeyW')
  const keep = setInterval(() => { void setHead(x, z).catch(() => {}) }, 200)
  await sleep(2500)
  res[label] = await take(4000)
  res[label].gap = await p.evaluate((x, z) => { const h = window.__oth.hero.pos; return +Math.hypot(h.x - x, h.z - z).toFixed(2) }, x, z)
  clearInterval(keep)
  await p.keyboard.up('KeyW'); await sleep(400)
}
const pushCarInto = async (label) => {
  await p.keyboard.down('KeyW'); await sleep(3000)
  res[label] = await take(4000)
  res[label].kmh = await p.evaluate(() => +window.__oth.car.speedKmh.toFixed(1))
  await p.keyboard.up('KeyW'); await sleep(600)
}
const home = await p.evaluate(() => { const c = window.__oth.car.pos; return { x: c.x, z: c.z } })

// ---- on foot
await p.evaluate(() => window.__oth.setCompanion('friend')); await sleep(4000)
await p.evaluate(() => window.__oth.foot()); await p.waitForFunction(() => window.__oth.onFoot, { timeout: 20000 }); await sleep(2500)
if (want('open')) {
  const h = await p.evaluate(() => { const o = window.__oth; return { x: o.hero.pos.x * 2 - o.car.pos.x, z: o.hero.pos.z * 2 - o.car.pos.z } })
  await p.keyboard.down('KeyW'); await setHead(h.x, h.z); await sleep(1000)
  res.open = await take(4000)
  await p.keyboard.up('KeyW'); await sleep(500)
}
if (want('walk·car')) {
  const c = await p.evaluate(() => { const c = window.__oth.car.pos; return { x: c.x, z: c.z } })
  await pushHeroInto(c.x, c.z, 'walk·car')
}
// a rock, a tree and a static mesh near the start
const sites = await p.evaluate(() => {
  const o = window.__oth, c = o.car.pos, R = o.physics.pw.R, w = o.physics.pw.world
  const rock = o.rockNear(c.x, c.z, 400), tree = o.treeNear(c.x, c.z, 400, -1, 6)
  // (the nearest fixed body's trimesh with ≥ 300 triangles: a building, a ruin, the kit)
  let mesh = null, md = 1e9
  w.forEachCollider((col) => {
    if (col.shapeType() !== R.ShapeType.TriMesh || !col.parent() || !col.parent().isFixed()) return
    const n = col.indices()?.length / 3 || 0
    if (n < 300) return
    const v = col.vertices(), t = col.translation()
    let x = 0, z = 0; for (let i = 0; i < v.length; i += 3) { x += v[i]; z += v[i + 2] }
    x = x / (v.length / 3) + t.x; z = z / (v.length / 3) + t.z
    const d = Math.hypot(x - c.x, z - c.z)
    if (d < md) { md = d; mesh = { x, z, tris: n, d: Math.round(d) } }
  })
  return { rock: rock && { x: rock.x, z: rock.z, s: rock.s }, tree: tree && { x: tree.x, z: tree.z }, mesh }
})
if (!sites.mesh) {
  // (none near the start: a repair shop's building — its ground and pieces brought in round it first)
  const at = await p.evaluate(() => { const o = window.__oth, sh = o.shops.list[0], q = o.shops.local(sh, 0, 0, 0); o.physics.follow(q.x, q.z); return { x: q.x, z: q.z } })
  await sleep(2500)
  sites.mesh = await p.evaluate((at) => {
    const o = window.__oth, R = o.physics.pw.R, w = o.physics.pw.world
    let best = null, bd = 1e9
    w.forEachCollider((col) => {
      const t = col.shapeType()
      if ((t !== R.ShapeType.TriMesh && t !== R.ShapeType.Cuboid && t !== R.ShapeType.ConvexPolyhedron) || !col.parent()?.isFixed()) return
      const c = col.translation(), d = Math.hypot(c.x - at.x, c.z - at.z)
      const n = t === R.ShapeType.TriMesh ? col.indices().length / 3 : 0
      if (d < 40 && (n >= 300 || !best) && d < bd + (n >= 300 ? 1e3 : 0)) { bd = d; best = { x: c.x, z: c.z, tris: n, kind: t === R.ShapeType.TriMesh ? 'trimesh' : 'box', d: Math.round(d) } }
    })
    return best
  }, at)
}
console.log('sites:', JSON.stringify(sites))
if (want('walk·rock') && sites.rock) { const r = sites.rock, R = r.s * 1.5 + 4; await heroAt(r.x + R, r.z, r.x, r.z); await sleep(1500); await pushHeroInto(r.x, r.z, 'walk·rock') }
if (want('walk·tree') && sites.tree) { const t = sites.tree; await heroAt(t.x + 5, t.z, t.x, t.z); await sleep(1500); await pushHeroInto(t.x, t.z, 'walk·tree') }
if (want('walk·mesh') && sites.mesh) { const m = sites.mesh; await heroAt(m.x + 14, m.z + 3, m.x, m.z); await sleep(1500); await pushHeroInto(m.x, m.z, 'walk·mesh') }
// ---- driving
await p.evaluate(() => window.__oth.setCompanion(null)); await sleep(1000)
// (back to the car and in)
await p.evaluate((h) => { const o = window.__oth; o.physics.follow(h.x, h.z) }, home)
const carPos = await p.evaluate(() => { const c = window.__oth.car.pos; return { x: c.x, z: c.z } })
await heroAt(carPos.x + 2, carPos.z, carPos.x, carPos.z); await sleep(1000)
await p.evaluate(() => window.__oth.foot()); await p.waitForFunction(() => !window.__oth.onFoot, { timeout: 20000 }).catch(() => {}); await sleep(2500)
if (want('drive')) {
  // (from the start's bay turned round — inland, open grass)
  const h0 = await p.evaluate(() => window.__oth.car.sim.heading)
  await p.evaluate((h) => { const o = window.__oth, c = o.car, t = c.sim.body.translation(); c.sim.place(t.x, o.height(t.x, t.z) + 0.6, t.z, h + Math.PI) }, h0)
  await sleep(1200)
  await p.keyboard.down('KeyW'); await sleep(2500)
  res.drive = await take(4000)
  res.drive.kmh = await p.evaluate(() => +window.__oth.car.speedKmh.toFixed(1))
  await p.keyboard.up('KeyW'); await sleep(800)
}
if (want('car·rock') && sites.rock) { const r = sites.rock, R = r.s * 1.5 + 12; await carAt(r.x + R, r.z, r.x, r.z); await sleep(1500); await pushCarInto('car·rock') }
if (want('car·tree') && sites.tree) { const t = sites.tree; await carAt(t.x + 12, t.z, t.x, t.z); await sleep(1500); await pushCarInto('car·tree') }
if (want('car·solid')) {
  // (the companion's car as Companion.ts makes it: a kinematic body of carSolid — the same model as ours, 14 m ahead)
  await carAt(home.x, home.z, home.x + 100, home.z); await sleep(1500)
  await p.evaluate(async () => {
    const o = window.__oth, c = o.car, pw = o.physics.pw, R = pw.R, V = await import('/src/oth/Vehicle.ts')
    const m = c.model, shape = { mesh: m.collider, hulls: m.hulls, front: m.front, rear: m.rear }
    const x = c.pos.x + 14, z = c.pos.z, y = o.height(x, z) + 0.6, h = Math.PI / 2
    const body = pw.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(x, y, z).setRotation({ x: 0, y: Math.sin(h / 2), z: 0, w: Math.cos(h / 2) }))
    for (const d of V.carSolid(R, shape)) pw.world.createCollider(d, body)
    window.__solid = body
  })
  await sleep(1500)
  await pushCarInto('car·solid')
  await p.evaluate(() => { window.__oth.physics.pw.world.removeRigidBody(window.__solid) })
}
if (want('car·car')) {
  // (a second car of the same model, parked 14 m ahead on open ground — the harness's own TruckSim, at rest)
  await carAt(home.x, home.z, home.x + 100, home.z); await sleep(1500)
  await p.evaluate(async () => {
    const o = window.__oth, c = o.car, V = await import('/src/gameplay/vehicle/VehicleSim.ts'), C = await import('/src/gameplay/vehicle/catalogue.ts')
    const s = new V.TruckSim(o.physics.pw, c.model, { ...C.vehicleDef(c.id).stock })
    const x = c.pos.x + 14, z = c.pos.z
    s.place(x, o.height(x, z) + 0.8, z, Math.PI / 2)
    window.__other = s
  })
  await sleep(2000)
  await pushCarInto('car·car')
  res['car·car'].moved = await p.evaluate(() => { const t = window.__other.body.translation(); return +(t.x - window.__oth.car.pos.x).toFixed(1) })
}
await p.screenshot({ path: `${dir}/last.png` })
const base = res.open ?? { p95: 8 }
for (const [k, r] of Object.entries(res)) console.log(`${k.padEnd(10)} ${JSON.stringify(r)}`)
for (const [k, r] of Object.entries(res)) {
  if (k === 'open' || k === 'drive' || k === 'car·car') continue
  const B = k.startsWith('car') && res.drive ? res.drive : base
  check(r.p95 <= B.p95 * 1.5 + 1.5 && r.step + r.cc <= Math.max(2, (B.step + B.cc) * 2), `${k}: frames p95 ${r.p95} ms (${B === base ? 'open' : 'driving'} ${B.p95}); physics ${r.step} + controller ${r.cc} ms a frame`)
}
check(errs.length === 0, errs.length ? `errors: ${errs.slice(0, 3).join(' | ')}` : 'nothing thrown')
await b.close()
console.log(ok ? 'what touching costs: all good' : 'what touching costs: FAILED')
process.exit(ok ? 0 : 1)
