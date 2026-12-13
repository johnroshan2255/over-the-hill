// compram.mjs [outDir] — THE COMPANION'S CAR RAMMED AND PUSHED (2026-12-11 — the user: "on a hill I want to hit his car
// for fun like in a real GTA game and push his car, budge it, give damage" — docs/PUSH.md, Companion.ts COMP_PHYS).
// Solo, the friend; his car brought beside yours on flat open ground, he in it, waiting; your car sent at its side (its
// speed set, no gas — a clean blow):
//   1  T-BONE at 32 km/h: his car knocked along (≥ 1 m); yours not stopped dead (a wall's blow: ~0 km/h after)
//   2  RAMMED at 54 km/h: his car knocked further (≥ 2 m) and dented, yours dented; neither thrown (≤ 1.2 m over the
//      ground, upright at the end); then he drives on again (still in his car, following you as you drive off)
//   3  HIS CAR PARKED (he's out, in yours): rammed at 25 km/h — it moves (≥ 0.5 m)
//   4  the frames pushing against the open
// `Q=compcar=old` (the A/B): his car a wall, as before (1, 2's push and 3 fail there, as they should).
//   node scripts/harness/compram.mjs [outDir]     env: PORT (5200), Q, CAR (your car — and so his: the same), STEPS=1 (each step of the blows)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const dir = process.argv[2] || 'vg/compram'
fs.mkdirSync(dir, { recursive: true })
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (c, w) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${w}`); if (!c) ok = false; return c }
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 240000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--window-size=960,540', '--mute-audio'], defaultViewport: { width: 960, height: 540 } })
const p = await b.newPage()
const errs = []
p.on('pageerror', (e) => { if (!/AudioContext/.test(e.message)) errs.push(e.message) })
await p.goto(`http://localhost:${process.env.PORT || 5200}/?tier=low&hour=14&time=0&save=0&sound=0&tips=0&tour=0&solorace=0&intro=0&companion=friend${process.env.CAR ? `&car=${process.env.CAR}` : ''}${process.env.Q ? `&${process.env.Q}` : ''}`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready && window.__oth.companion && window.__oth.car?.sim, { timeout: 240000, polling: 500 })
await sleep(3000)
const look = () => p.evaluate(() => window.__oth.companion.mode)
const key = async (code, ms = 120) => { await p.keyboard.down(code); await sleep(ms); await p.keyboard.up(code) }
const footIs = async (v, s = 25) => { for (let i = 0; i < s * 4 && !(await p.evaluate((v) => { const o = window.__oth; return o.onFoot === v && (!v || o.hero.state === 'move') }, v)); i++) await sleep(250); await sleep(v ? 1500 : 600) }
// (to the bays' open turf and a FLAT, CLEAR spot there — 0.6 m of rise within 14 m at most, no water within 20,
//  nothing solid within 12)
const CAR = { x: -438.3, z: -1261.8, h: -1.919 }, F = [-Math.sin(CAR.h), -Math.cos(CAR.h)]
await p.evaluate((b) => { const o = window.__oth; o.car.physics.follow(b.x, b.z); o.car.placeAt(b.x, b.z, b.h) }, { x: CAR.x + F[0] * 40, z: CAR.z + F[1] * 40, h: CAR.h })
await sleep(4000)
// (flat ground in this valley IS the lakeside — nothing flat is further from water, looked for out to 450 m — so the
//  blows are sent AWAY from the water where there is a choice (`send`), and a case that ends in the lake all the same
//  says so and is not judged: a Forty and the friend's did, 75 m from the spot, and could not back away — the lake's
//  doing)
const spot = await p.evaluate(async () => {
  const o = window.__oth, pw = o.physics.pw, R = pw.R, PW = await import('/src/physics/PhysicsWorld.ts'), G = PW.Groups, c = o.car.pos
  const box = new R.Cuboid(12, 2, 12), solid = PW.group(0xffff, G.Static | G.StaticMesh | G.Place)
  const ok = (x, z) => {
    const y = o.height(x, z); let lo = y, hi = y
    for (let a = 0; a < 12; a++) for (const r of [5, 10, 14]) { const h = o.height(x + Math.cos(a * Math.PI / 6) * r, z + Math.sin(a * Math.PI / 6) * r); lo = Math.min(lo, h); hi = Math.max(hi, h) }
    if (hi - lo > 0.6) return false
    // (no tree within 9 m — the trees' own list: the physics holds only those near the car — coopram.mjs, 2026-12-13)
    if (o.world.trees.nearest(x, z, 9)) return false
    for (let a = 0; a < 8; a++) if (o.map.waterAt(x + Math.cos(a * Math.PI / 4) * 20, z + Math.sin(a * Math.PI / 4) * 20) !== null) return false
    let hit = false
    pw.world.intersectionsWithShape({ x, y: y + 2, z }, { x: 0, y: 0, z: 0, w: 1 }, box, (col) => { const p = col.parent(); if (p?.isDynamic() || p?.isKinematic()) return true; hit = true; return false }, undefined, solid)
    return !hit
  }
  for (let r = 20; r < 800; r += 6) for (let k = 0; k < 36; k++) { const x = c.x + Math.cos(k * Math.PI / 18) * r, z = c.z + Math.sin(k * Math.PI / 18) * r; if (ok(x, z)) return { x, z } }
  return null
})
await p.evaluate(async () => { const PW = await import('/src/physics/PhysicsWorld.ts'); window.__G = PW.group(0xffff, PW.Groups.Static | PW.Groups.StaticMesh | PW.Groups.Place) })
if (!check(!!spot, `a flat, clear spot found (${spot ? [Math.round(spot.x), Math.round(spot.z)] : '—'})`)) process.exit(1)
// (at the spot, facing north; him into his own car: you out, he put 31 m off — past the 15 m he would walk to your
//  door from: a pick-up's is nearer than a jeep's —, you in and away — he takes his car)
await p.evaluate((s) => { const o = window.__oth; o.car.physics.follow(s.x, s.z); o.car.placeAt(s.x, s.z + 12, 0) }, spot)
await sleep(3000)
await key('KeyF'); await footIs(true)
// (he out of your car too — a pick-up's door takes him 4 s, a jeep's 2)
for (let i = 0; i < 40 && (await look()) !== 'foot'; i++) await sleep(500)
await sleep(1000)
await p.evaluate(() => { const o = window.__oth, y = o.youPos(); o.companion.standAt(y.x + 25, y.z + 18) })
await key('KeyF'); await footIs(false)
// (driven on till he has taken it: stopped within 15 m of him on his way to it, he'd get in with you instead)
await p.keyboard.down('KeyW')
for (let i = 0; i < 30 && (await look()) !== 'car'; i++) await sleep(500)
await p.keyboard.up('KeyW')
check((await look()) === 'car', `he is in his own car (${await look()})`)
/** you drive on a little and stop: he pulls up behind you and waits, in his car */
const pullUp = async (ms) => {
  await p.keyboard.down('KeyW'); await sleep(ms); await p.keyboard.up('KeyW')
  await p.keyboard.down('Space'); await sleep(1500); await p.keyboard.up('Space')
  for (let i = 0; i < 24; i++) { await sleep(500); if (await p.evaluate(() => { const c = window.__oth.companion; return c.mode === 'car' && Math.abs(c.carSpeed) < 0.2 && (!c.sim || Math.abs(c.sim.speed) < 0.2) })) break }
  await sleep(800)
}
const his = () => p.evaluate(() => { const o = window.__oth, c = o.companion, P = c.car.root.position, q = c.car.root.quaternion; return { scriptT: +c.scriptT.toFixed(1), knockT: +c.knockT.toFixed(2), helped: c.helped, dyn: c.carBody ? c.carBody.isDynamic() : null, x: P.x, z: P.z, y: P.y - o.height(P.x, P.z), up: 1 - 2 * (q.x * q.x + q.z * q.z), whole: c.car.damage ? c.car.damage.whole : null, mode: c.mode, knocks: c.knocks ? c.knocks.n : 0, phys: !!c.sim } })
const mine = () => p.evaluate(() => { const o = window.__oth, c = o.car, q = c.root.quaternion; return { x: c.pos.x, z: c.pos.z, whole: c.damage ? c.damage.whole : null, up: 1 - 2 * (q.x * q.x + q.z * q.z) } })
/** your car set 12 m from his — at his SIDE (a T-bone), his FRONT (head-on) or his BACK —, facing him, and sent at
 *  him at v m/s: held at that till the two all but touch (rolling, a car off the gas brakes itself), then left to the
 *  blow; your speed toward him (km/h), his car's and yours height over the ground, his upright, every 50 ms */
const send = (v, ms, from) => p.evaluate((v, ms, from) => new Promise((res) => {
  const o = window.__oth, b = o.car.sim.body, C = o.companion, H = C.car.root.position, t = b.translation(), pw0 = o.physics.pw
  const hy = C.sim ? C.sim.heading : C.carYaw, fx = -Math.sin(hy), fz = -Math.cos(hy)
  // (the way from him to where your car starts — the other side, the other end, if something stands there or the
  //  ground falls away: his car has been knocked about the flat since it was found)
  const G = window.__G, box = new pw0.R.Cuboid(1.4, 1, 2.8)
  const free = (x, z) => { if (Math.abs(o.height(x, z) - o.height(H.x, H.z)) > 1 || o.map.waterAt(x, z) !== null) return false; let hit = false; pw0.world.intersectionsWithShape({ x, y: o.height(x, z) + 1.6, z }, { x: 0, y: 0, z: 0, w: 1 }, box, (col) => { const pp = col.parent(); if (pp?.isDynamic() || pp?.isKinematic()) return true; hit = true; return false }, undefined, G); return !hit }
  let [dx, dz] = from === 'front' ? [fx, fz] : from === 'back' ? [-fx, -fz] : [-fz, fx]
  // (… or the blow would send him toward water within 45 m and the other way is dry — a head-on then his tail's)
  const wet = (ax, az) => [15, 30, 45].some((r) => o.map.waterAt(H.x - ax * r, H.z - az * r) !== null)
  const can = (ax, az) => free(H.x + ax * 12, H.z + az * 12) && free(H.x + ax * 6, H.z + az * 6)
  if (!can(dx, dz) || (from !== 'back' && wet(dx, dz) && !wet(-dx, -dz) && can(-dx, -dz))) { dx = -dx; dz = -dz }
  const x = H.x + dx * 12, z = H.z + dz * 12, ux = -dx, uz = -dz, yaw = Math.atan2(-ux, -uz), out = []
  b.setTranslation({ x, y: t.y - o.height(t.x, t.z) + o.height(x, z), z }, true)
  b.setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, true)
  b.setAngvel({ x: 0, y: 0, z: 0 }, true)
  b.setLinvel({ x: ux * v, y: 0, z: uz * v }, true)
  const t0 = performance.now()
  const pw = o.physics.pw, was = pw.afterStep
  let held = true
  pw.afterStep = () => { was?.(); if (!held) return; const q = b.translation(); if (Math.hypot(H.x - q.x, H.z - q.z) < (from === 'side' ? 4.4 : 5.6)) { held = false; return } const lv = b.linvel(); b.setLinvel({ x: ux * v, y: lv.y, z: uz * v }, true) }
  setTimeout(() => { held = false; pw.afterStep = was }, ms)
  const f = () => { const c = o.car, h = o.companion.car.root, q = h.quaternion, lv = b.linvel(); out.push([Math.round(performance.now() - t0), +((lv.x * ux + lv.z * uz) * 3.6).toFixed(1), +(h.position.y - o.height(h.position.x, h.position.z)).toFixed(2), +(1 - 2 * (q.x * q.x + q.z * q.z)).toFixed(2), +(c.pos.y - o.height(c.pos.x, c.pos.z)).toFixed(2)]); if (performance.now() - t0 < ms) setTimeout(f, 50); else res(out) }
  f()
}), v, ms, from)
const st = () => p.evaluate(() => { const o = window.__oth, c = o.companion, d = o.car.damage; return { yours: { kmh: +o.car.speedKmh.toFixed(1), engine: d ? Math.round(d.engine) : null, drive: d ? +d.drive.toFixed(2) : null, dead: d ? d.dead : null, wheels: d ? d.wheels.map((w) => [+(w.bend * 57.3).toFixed(0), w.flat ? 1 : 0, w.gone ? 1 : 0]) : null, pushed: { ...o.car.pushed } }, mode: c.mode, pace: +c.carSpeed.toFixed(2), sim: c.sim ? +c.sim.speed.toFixed(2) : null, knockT: +c.knockT.toFixed(2), joinK: +c.joinK.toFixed(2), helped: c.helped, scriptT: +c.scriptT.toFixed(1), youOnFoot: o.onFoot, d: +Math.hypot(c.carP.x - o.youPos().x, c.carP.z - o.youPos().z).toFixed(1) } })
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
const gaps = async (ms) => { await p.evaluate(() => { window.__g = []; let t0 = performance.now(); window.__gOn = true; const f = (t) => { window.__g.push(t - t0); t0 = t; if (window.__gOn) requestAnimationFrame(f) }; requestAnimationFrame(f) }); await sleep(ms); const g = (await p.evaluate(() => { window.__gOn = false; return window.__g.slice(1) })).sort((a, b) => a - b); return +g[Math.floor(g.length * 0.95)].toFixed(1) }
const repair = () => p.evaluate(() => { const o = window.__oth; for (const d of [o.car.damage, o.companion.car.damage]) if (d && !d.whole) d.repair() })

const probe = async () => { if (process.env.STEPS) await p.evaluate(() => { const o = window.__oth, pw = o.physics.pw, was = pw.afterStep; window.__st = []; const t0 = performance.now(); pw.afterStep = () => { was?.(); const b = o.car.sim.body, c = o.companion, hb = c.carBody; if (!hb) return; const a = b.translation(), h = hb.translation(), va = b.linvel(), vh = hb.linvel(); let md = 9, n = 0, nn = null, ty = ''; for (let i = 0; i < b.numColliders(); i++) pw.world.contactPairsWith(b.collider(i), (c2) => { if (c2.parent()?.handle !== hb.handle) return; pw.world.contactPair(b.collider(i), c2, (mf, fl) => { for (let k = 0; k < mf.numContacts(); k++) { n++; if (mf.contactDist(k) < md) { md = mf.contactDist(k); const q = mf.normal(); nn = [+(fl ? -q.x : q.x).toFixed(2), +(fl ? -q.y : q.y).toFixed(2), +(fl ? -q.z : q.z).toFixed(2)]; ty = b.collider(i).shape.type + '/' + c2.shape.type } } }) }); const f = o.car.sim.axes().f, dx = h.x - a.x, dz = h.z - a.z; if (window.__st.length < 120 && performance.now() - t0 < 2000) window.__st.push([Math.round(performance.now() - t0), +Math.hypot(dx, dz).toFixed(2), +Math.hypot(va.x, va.z).toFixed(1), +Math.hypot(vh.x, vh.z).toFixed(1), n, +md.toFixed(3), ty, nn, 'toHim', +(dx * f[0] + dz * f[2]).toFixed(2), +(dx * f[2] - dz * f[0]).toFixed(2), 'yaw', +o.car.sim.heading.toFixed(2), +c.sim.heading.toFixed(2), 'wy', +b.angvel().y.toFixed(2), +hb.angvel().y.toFixed(2), 'slide', +Math.hypot(c.slide.x, c.slide.z).toFixed(2), 'kT', +c.knockT.toFixed(2), 'hisMass', Math.round(hb.mass())]) } }) }
const dump = async () => { if (!process.env.STEPS) return; const st2 = await p.evaluate(() => window.__st); const i0 = Math.max(0, st2.findIndex((r) => r[4] > 0) - 2); for (const r of st2.slice(i0, i0 + 24)) console.log('     ', JSON.stringify(r)) }
console.log('\n— 1 · T-bone at 32 km/h, he waits in his car —')
await pullUp(2500)
await repair()
let h0 = await his(), y0 = await mine()
console.log(`   his car: ${h0.phys ? 'a car of the physics' : 'kinematic'}, he ${h0.mode}, ${dist(h0, y0).toFixed(1)} m from yours`)
const open = await gaps(1500)
await probe()
let tr = await send(9, 2500, 'side')
await dump()
await sleep(800)
let h1 = await his()
let hit = tr.findIndex((s, i) => i > 0 && s[1] < tr[i - 1][1] - 3)
let after = hit >= 0 ? Math.max(...tr.slice(hit + 1, hit + 4).map((s) => s[1])) : null
console.log(`   your speed at him: ${tr.filter((_, i) => i % 4 === 0).map((s) => s[1]).join(' ')} km/h; his car moved ${dist(h0, h1).toFixed(2)} m, knocked ${h1.knocks - h0.knocks}×`)
check(dist(h0, h1) >= 1, `his car knocked along (${dist(h0, h1).toFixed(2)} m)`)
check(after !== null && after > 6, `yours not stopped dead by it (${after} km/h after the blow — a wall's: ~0)`)

console.log('\n— 1b · T-bone at 54 km/h —')
await sleep(3000)
await pullUp(2500)
await repair()
h0 = await his()
tr = await send(15, 2500, 'side')
await sleep(1500)
h1 = await his()
{ const m = await mine(), top = Math.max(...tr.map((s) => Math.max(s[2], s[4]))), low = Math.min(...tr.map((s) => s[3]))
  console.log(`   (his at most ${Math.max(...tr.map((s) => s[2]))} m over the ground, yours ${Math.max(...tr.map((s) => s[4]))}; he ${h1.mode})`)
  if (top > 1.2) { console.log('   ' + JSON.stringify(tr.filter((_, i) => i % 3 === 0))); console.log('   ' + JSON.stringify(await p.evaluate(() => { const o = window.__oth, c = o.companion, r = c.car.root.position; return { carOn: c.carOn, shown: c.car.root.visible, root: [r.x, r.y, r.z].map((v) => +v.toFixed(1)), carP: [c.carP.x, c.carP.y, c.carP.z].map((v) => +v.toFixed(1)), ground: +o.height(r.x, r.z).toFixed(1), you: [o.car.pos.x, o.car.pos.y, o.car.pos.z].map((v) => +v.toFixed(1)), phys: !!c.sim, surface: +o.physics.surface(r.x, r.z, o.height(r.x, r.z)).toFixed(1) } }))) }
  console.log(`   his car moved ${dist(h0, h1).toFixed(2)} m; the most either was over the ground ${top} m; his least upright ${low}, at the end ${h1.up.toFixed(2)}`)
  check(dist(h0, h1) >= 2, `his car shoved sideways (${dist(h0, h1).toFixed(2)} m)`)
  // (a tall, narrow one — the Lynx — struck square on its side at 54 km/h goes up on two wheels, to 54° once, and comes
  //  down on four: a real one's way too; over on its side or its roof is what is not allowed)
  check(top < 1.2 && low > 0.35 && h1.up > 0.8 && m.up > 0.8, `not thrown, not rolled over (least upright ${low}, on its wheels at the end)`) }
console.log('\n— 2 · rammed head-on at 54 km/h —')
await sleep(3000)
await pullUp(3000)
await repair()
h0 = await his()
console.log('   before:', dist(h0, await mine()).toFixed(1), 'm apart;', JSON.stringify(await st()))
if (process.env.STEPS) console.log('   bounds:', JSON.stringify(await p.evaluate(() => { const o = window.__oth, out = []; for (const b of [o.car.sim.body, o.companion.carBody]) for (let i = 0; i < b.numColliders(); i++) { const c = b.collider(i); if ((c.collisionGroups() >>> 16) & 0x1000) { const v = c.shape.vertices, lo = [9, 9, 9], hi = [-9, -9, -9]; for (let k = 0; k < v.length; k += 3) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], v[k + a]); hi[a] = Math.max(hi[a], v[k + a]) } out.push({ n: v.length / 3, lo: lo.map((x) => +x.toFixed(2)), hi: hi.map((x) => +x.toFixed(2)), g: c.collisionGroups().toString(16) }) } } return out })))
await probe()
tr = await send(15, 2500, 'front')
console.log('   ' + tr.filter((_, i) => i % 2 === 0).map((s) => s[1]).join(' '))
await dump()
await sleep(1500)
h1 = await his()
const m2 = await mine()
const top = Math.max(...tr.map((s) => Math.max(s[2], s[4]))), low = Math.min(...tr.map((s) => s[3]))
console.log(`   his car before: ${JSON.stringify(h0)}`)
console.log(`   his car moved ${dist(h0, h1).toFixed(2)} m; the most either was over the ground ${top} m; his least upright ${low}, at the end ${h1.up.toFixed(2)}; dents: his ${h1.whole === false}, yours ${m2.whole === false}`)
check(dist(h0, h1) >= 2, `his car knocked further (${dist(h0, h1).toFixed(2)} m)`)
check(h1.whole === false && m2.whole === false, `both dented (his whole: ${h1.whole}, yours: ${m2.whole})`)
check(top < 1.2 && h1.up > 0.8 && m2.up > 0.8, 'neither thrown, both on their wheels at the end')
await sleep(2500)
for (let i = 0; i < 20 && Math.abs(await p.evaluate(() => window.__oth.car.speedKmh)) > 1; i++) await sleep(500)
// (and on again: you drive off, he follows in his car)
const h1b = await his()
console.log('    before driving off', JSON.stringify(await st()))
// (nose to nose after it: you back away — S)
await p.keyboard.down('KeyS'); await sleep(1500)
const diag = () => p.evaluate(() => {
  const o = window.__oth, c = o.car, b = c.sim.body, pw = o.physics.pw, hb = o.companion.carBody, hs = o.companion.sim
  const pairs = []
  for (let i = 0; i < b.numColliders(); i++) { const c1 = b.collider(i); pw.world.contactPairsWith(c1, (c2) => { const pp = c2.parent(); if (!pp) return; let n = 0, md = 9, nx = 0, nz = 0, ny = 0; pw.world.contactPair(c1, c2, (mf, fl) => { const nn = mf.normal(); for (let k = 0; k < mf.numContacts(); k++) { n++; md = Math.min(md, mf.contactDist(k)) } nx = fl ? -nn.x : nn.x; ny = fl ? -nn.y : nn.y; nz = fl ? -nn.z : nn.z }); if (n) pairs.push({ mine: [i, c1.shape.type, (c1.collisionGroups() >>> 16).toString(16)], other: [pp.handle === hb?.handle ? 'HIS' : pp.isFixed() ? 'fixed' : pp.isKinematic() ? 'kin' : 'dyn', c2.shape.type, (c2.collisionGroups() >>> 16).toString(16)], n, md: +md.toFixed(3), normal: [+nx.toFixed(2), +ny.toFixed(2), +nz.toFixed(2)] }) }) }
  const f = c.sim.axes ? c.sim.axes().f : null, v = b.linvel(), t = b.translation(), ht = hb ? hb.translation() : null, hv = hb ? hb.linvel() : null
  return { kmh: +c.speedKmh.toFixed(1), fwd: f ? +(v.x * f[0] + v.z * f[2]).toFixed(2) : null, toHim: ht && f ? +((ht.x - t.x) * f[0] + (ht.z - t.z) * f[2]).toFixed(2) : null, side: ht && f ? +((ht.x - t.x) * f[2] - (ht.z - t.z) * f[0]).toFixed(2) : null, dy: ht ? +(ht.y - t.y).toFixed(2) : null, wheels: c.sim.wheels.map((w) => w.contact ? 1 : 0), ctl: { ...c.sim.controls }, gear: c.sim.gear ?? c.sim.gearIndex ?? null, ccd: b.isCcdEnabled(), his: hb ? { type: hb.bodyType(), v: +Math.hypot(hv.x, hv.z).toFixed(2), ctl: hs ? { ...hs.controls } : null, ccd: hb.isCcdEnabled(), sleeping: hb.isSleeping() } : null, pairs: pairs.filter((q) => q.other[0] !== 'fixed' || q.md < 0) }
})
const d1 = await diag()
if (Math.abs(d1.kmh) < 2) {
  console.log('    STUCK under S:', JSON.stringify(d1))
  await p.screenshot({ path: `${dir}/stuck.png` })
  // (is it his car that holds it? his body moved 30 m off for a moment)
  await p.evaluate(() => { const c = window.__oth.companion, b = c.carBody, t = b.translation(); window.__hisAt = { x: t.x, y: t.y, z: t.z }; c.__away = true; b.setTranslation({ x: t.x + 30, y: t.y + 40, z: t.z }, true) })
  await sleep(300)
  console.log('    his car lifted away, 0.3 s on:', JSON.stringify((({ kmh, fwd, pairs }) => ({ kmh, fwd, pairs }))(await diag())))
} else console.log('    backing away:', d1.kmh, 'km/h')
const wetNow = await p.evaluate(() => { const o = window.__oth, y = o.car.pos, P = o.companion.carP; return o.map.waterAt(y.x, y.z) !== null || o.map.waterAt(P.x, P.z) !== null })
if (wetNow) console.log('    (the blow carried them into the lake: backing away not judged)')
else check(Math.abs(d1.kmh) >= 2, `your car free of his after it (${d1.kmh} km/h backing away)`)
await p.keyboard.up('KeyS')
await p.keyboard.down('KeyS')
// (up to 12 s: rammed nose to nose and left facing anywhere, he first turns his car back onto your way — a car of
//  the physics while yours is within 16 m, eased round at a walk — then follows)
let h1c = h1b
for (let i = 0; i < 24 && !(i >= 12 && dist(h1b, h1c) > 3); i++) { await sleep(500); h1c = await his(); if (process.env.DBG) console.log('      ' + JSON.stringify(await p.evaluate(() => { const o = window.__oth, c = o.companion, y = o.car.pos, P = c.carP, r = (v) => +(+v).toFixed(2); return { mode: c.mode, sim: !!c.sim, kept: !!c.kept, kin: !!c.kin, solidOn: c.solid ? c.solid.body.isEnabled() : null, v: r(c.carSpeed), simV: c.sim ? r(c.sim.speed) : null, knockT: r(c.knockT), idle: r(c.physIdle), fromKnock: c.fromKnock, joinK: r(c.joinK), hd: c.sim ? r(c.sim.heading) : null, yaw: r(c.carYaw), toYou: r(Math.atan2(-(y.x - P.x), -(y.z - P.z))), up: c.sim ? r(c.sim.up ?? 9) : null, ctl: c.sim ? [r(c.sim.controls.throttle), r(c.sim.controls.steer), c.sim.controls.handbrake, r(c.sim.controls.footBrake), c.sim.controls.towed] : null, arc: r(c.arc), arcS: r(c.arcStart), stuck: r(c.simStuckT), helped: c.helped, wheels: c.sim ? c.sim.wheels.map((w) => (w.contact ? 1 : 0)).join('') : null, offWay: c.offWay, scriptT: r(c.scriptT), d: r(Math.hypot(P.x - y.x, P.z - y.z)), you: r(o.car.speedKmh) } }))) }
await p.keyboard.up('KeyS')
const h2 = await his()
console.log('   ', JSON.stringify(await st()))
console.log(`   driving off: he is ${h2.mode}, his car ${dist(h1b, h2).toFixed(1)} m on`)
check(h2.mode === 'car' && dist(h1b, h2) > 3, `he drives on after it (${h2.mode}, ${dist(h1b, h2).toFixed(1)} m)`)

console.log('\n— 3 · his car parked (he out of it): rammed from behind at 25 km/h —')
await p.keyboard.down('Space'); await sleep(1500); await p.keyboard.up('Space')
for (let i = 0; i < 30; i++) { await sleep(500); if (await p.evaluate(() => { const c = window.__oth.companion; return Math.abs(c.carSpeed) < 0.2 && (!c.sim || Math.abs(c.sim.speed) < 0.2) })) break }
await sleep(1500)
await key('KeyF'); await footIs(true)
for (let i = 0; i < 30 && (await look()) !== 'foot'; i++) await sleep(500)
console.log(`   he: ${await look()}`, JSON.stringify(await st()))
await key('KeyF'); await footIs(false)
await sleep(2500)
h0 = await his()
console.log(`   he: ${h0.mode}; his car ${h0.phys ? 'a car of the physics' : 'kinematic'}, ${dist(h0, await mine()).toFixed(1)} m from yours`)
const push = gaps(2500)
await send(7, 2500, 'back')
const hold = await push
await sleep(1500)
h1 = await his()
console.log(`   his parked car moved ${dist(h0, h1).toFixed(2)} m`)
console.log(`   his car before: ${JSON.stringify(h0)}; after: ${JSON.stringify(h1)}`)
check(dist(h0, h1) >= 0.5, `the parked car pushed (${dist(h0, h1).toFixed(2)} m)`)
console.log(`\n— 4 · frames: p95 ${hold} ms pushing, ${open} in the open —`)
check(hold <= open * 1.5 + 2, 'no cost to the frame')
await p.screenshot({ path: `${dir}/after.png` })
check(errs.length === 0, errs.length ? `errors: ${errs.slice(0, 3).join(' | ')}` : 'no page errors')
await b.close()
console.log(ok ? 'ALL PASS' : 'SOME FAILED')
process.exit(ok ? 0 : 1)
