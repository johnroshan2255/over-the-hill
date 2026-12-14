// wreckertest.mjs [outDir] — THE WRECKER, SOLO (Wrecker.ts — docs/WRECKER.md; 2026-12-12, the user: "add it to the game
// with the lift working … it parks near the garage … players use it to bring their own or others' broken cars to the
// garage by lifting them, GTA SA style, front or back, broken or not"):
//   1 PARKED: a wrecker by every garage, drawn near one, beside its shed, nose out, on clear ground
//   2 TAKEN: out of our car, by the wrecker's door — "Drive the wrecker", F: we're in it, our car left where it stood
//     (drawn there, our paint, solid)
//   3 THE LIFT: I — down, its arms out; backed up to our car's front — "Lift your … by its front", the lift run out to it;
//     I — up: the front wheels off the ground, the car towed on its back pair as we drive; the truck feels the load
//   4 LET DOWN, FOLDED: I — on the ground, solid again; I — folded up
//   5 BY ITS BACK: the car turned round, lifted by its back
//   6 DELIVERED: driven onto a garage's circle with our car up — we're in our car, in the garage
//   7 BACK: a wrecker taken again, F by our own car — back in it; the wrecker left, home once we're 250 m off
//   8 the save: never the wrecker as our car; no errors
// Pictures of each.   node scripts/harness/wreckertest.mjs <outdir>   env: PORT (5200), TIER (low), CAR (sierra)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const out = process.argv[2] ?? 'wreckershots'
fs.mkdirSync(out, { recursive: true })
const PORT = process.env.PORT || 5200, BASE = `http://localhost:${PORT}`, CAR = process.env.CAR || 'sierra'
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (c, what) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${what}`); if (!c) ok = false }
const errs = []
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 600000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--window-size=1280,720', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
p.on('pageerror', (e) => { errs.push(e.message); console.log('[pageerror]', e.message) })
p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) { errs.push(m.text().slice(0, 200)); console.log('[console]', m.text().slice(0, 300)) } })
await p.goto(`${BASE}/?tier=${process.env.TIER || 'low'}&hour=12&time=0&save=0&dpr=fixed&weather=clear&sound=0&tour=0&tips=0&intro=0&companion=off&solorace=0&car=${CAR}${process.env.Q ? '&' + process.env.Q : ''}`, { waitUntil: 'load', timeout: 180_000 })
await p.waitForFunction(() => window.__oth?.ready, { timeout: 240_000, polling: 250 })
await sleep(3000)
const shot = async (name) => { await sleep(200); await p.screenshot({ path: `${out}/${name}.png` }) }
const key = async (code, ms = 60) => { await p.keyboard.down(code); await sleep(ms); await p.keyboard.up(code) }
const W = () => p.evaluate(() => window.__oth.wrecker.state)
const until = async (f, arg, ms = 15000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await p.evaluate(f, arg)) return true; await sleep(150) } return false }
const onFoot = () => p.evaluate(() => window.__oth.hero.root.visible)

// ---------------------------------------------------------------------------------------------------- 1 parked
console.log('\n— 1 · parked by the garage —')
const SHOP = 'Falls Road Garage'
const near = await p.evaluate((name) => {
  const o = window.__oth, s = o.shops.list.find((q) => q.l.name === name), c = o.car
  // (our car on the apron's track, 22 m out of the door, facing away down the track — a tow drives off, not onto the circle)
  const at = o.shops.local(s, 0, 0, 22)
  c.physics.follow(at.x, at.z); c.placeAt(at.x, at.z, s.l.rot + Math.PI)
  return { x: at.x, z: at.z, rot: s.l.rot, id: s.l.id }
}, SHOP)
await sleep(2500)
check(await until(() => window.__oth.wrecker.state.bays.some((b) => b.drawn), null, 30000), 'a wrecker drawn near the garage')
let st = await W()
check(st.bays.length === 4, `a wrecker by each of the ${st.bays.length} garages`)
const bay = st.bays.find((b) => b.shop === near.id)
check(!!bay && Math.hypot(bay.x - near.x, bay.z - near.z) < 40, `this garage's beside its shed (${bay && Math.hypot(bay.x - near.x, bay.z - near.z).toFixed(1)} m from our car)`)
await shot('1_parked')

// ---------------------------------------------------------------------------------------------------- 2 taken
console.log('\n— 2 · taken —')
const left = await p.evaluate(() => { const c = window.__oth.car; return { x: c.pos.x, z: c.pos.z, id: c.id } })
await p.evaluate(() => window.__oth.foot())
check(await until(() => window.__oth.hero.root.visible && window.__oth.hero.state === 'move' && !window.__oth.fuel.gate.cut, null, 15000), 'out of our car, on foot')
// (walked to the wrecker's driver's door: stood there)
await p.evaluate((bay) => {
  const o = window.__oth, rc = o.wrecker.bays.find((b) => b.shop.l.id === bay.shop).rc, d = rc.driverSeat.door.applyQuaternion(rc.root.quaternion).add(rc.root.position)
  o.hero.shift(d.x - o.hero.pos.x, o.height(d.x, d.z) + 0.05 - o.hero.pos.y, d.z - o.hero.pos.z)
}, bay)
await sleep(600)
const prompt = await p.evaluate(() => window.__oth.wrecker.action())
check(prompt === 'Drive the wrecker', `by its door: "${prompt}"`)
await shot('2a_by_its_door')
await p.evaluate(() => window.__oth.foot())
check(await until(() => window.__oth.car.id === 'wrecker' && !window.__oth.fuel.gate.onFoot && !window.__oth.fuel.gate.cut, null, 20000), 'F: in the wrecker')
await sleep(1500)
st = await W()
check(st.own?.id === left.id && Math.hypot(st.own.x - left.x, st.own.z - left.z) < 0.5, `our ${left.id} left where it stood (${st.own && Math.hypot(st.own.x - left.x, st.own.z - left.z).toFixed(2)} m off)`)
check(await p.evaluate(() => !!window.__oth.wrecker.own.solid), 'our car solid where it stands')
check(await p.evaluate(() => window.__oth.car.rig?.parts.length === 26), 'the wrecker\'s rig: 26 moving parts')
await shot('2b_in_the_wrecker')

// ---------------------------------------------------------------------------------------------------- 3 the lift
console.log('\n— 3 · the lift —')
await key('KeyI')
check(await until(() => { const s = window.__oth.wrecker.state.lift; return s.state === 1 && !s.busy }, null, 8000), 'I: the lift down, its arms out')
st = await W()
check(Math.abs(st.lift.arm - Math.PI / 2) < 0.02, `arms open (${st.lift.arm.toFixed(2)} rad)`)
await shot('3a_lift_down')
// (backed up to our car's front: the truck set so its cradle's at our car's front axle, 0.25 m short — the lift runs out)
const placeFor = (end, short) => p.evaluate((end, short) => {
  const o = window.__oth, W = o.wrecker, own = W.own.rc, tr = own.model, c = o.car, V = c.pos.constructor
  const k = end === 0 ? 0 : 2, ax = new V((tr.wheelPos[k][0] + tr.wheelPos[k + 1][0]) / 2, tr.wheelPos[k][1], (tr.wheelPos[k][2] + tr.wheelPos[k + 1][2]) / 2)
  ax.applyQuaternion(own.root.quaternion).add(own.root.position)
  const f = new V(0, 0, -1).applyQuaternion(own.root.quaternion), h0 = Math.atan2(-f.x, -f.z), h = end === 0 ? h0 : h0 + Math.PI
  const c0 = W.cradleRest(c.model, c.rig, new V())
  const z = c0.z + short, cs = Math.cos(h), sn = Math.sin(h)
  const x = ax.x - (c0.x * cs + z * sn), zz = ax.z - (-c0.x * sn + z * cs)
  c.physics.follow(x, zz); c.placeAt(x, zz, h)
  return { x, z: zz, h }
}, end, short)
await placeFor(0, 0.25)
check(await until(() => !!window.__oth.wrecker.state.under, null, 8000), 'backed up to it: the lift finds our car')
await sleep(1500)
st = await W()
check(st.under?.to === 0 && st.under.end === 0, `under its front (to ${st.under?.to}, end ${st.under?.end})`)
check(st.under && st.under.ext > 0.1, `the lift run out to it (${st.under?.ext.toFixed(2)} m), its wings to its track (${st.under?.wing.toFixed(2)} m)`)
const pr = await p.evaluate(() => window.__oth.wrecker.prompt())
check(/^Lift your .* by its front$/.test(pr?.[1] ?? ''), `the prompt: "${pr?.[1]}"`)
await shot('3b_under_its_front')
const y0 = await p.evaluate(() => window.__oth.wrecker.own.rc.root.position.y)
await key('KeyI')
check(await until(() => { const s = window.__oth.wrecker.state; return s.lift.state === 2 && !s.lift.busy }, null, 8000), 'I: up')
await sleep(500)
st = await W()
const lifted = await p.evaluate(() => { const o = window.__oth.wrecker.own, tr = o.rc.model, q = o.rc.root.quaternion, V = o.rc.root.position.constructor
  const fr = new V(0, tr.wheelPos[0][1], tr.wheelPos[0][2]).applyQuaternion(q).add(o.rc.root.position), re = new V(0, tr.wheelPos[2][1], tr.wheelPos[2][2]).applyQuaternion(q).add(o.rc.root.position)
  const g = (v) => v.y - tr.wheelPos[0][1] - window.__oth.height(v.x, v.z)
  return { front: g(fr), rear: g(re) } })
check(st.own.towed && lifted.front > 0.12 && Math.abs(lifted.rear) < 0.12, `its front wheels ${lifted.front.toFixed(2)} m off the ground, its back ones on it (${lifted.rear.toFixed(2)})`)
check(st.felt > 3000, `the truck feels its weight (${(st.felt / 1000).toFixed(1)} kN)`)
await shot('3c_lifted')
// (towed: 7 s of driving)
// (the towed car's lifted axle against the truck's cradle, as drawn: how far apart — it rides IN the cradle)
const onCradle = () => p.evaluate(() => { const o = window.__oth, W = o.wrecker, c = o.car, own = W.own.rc, tr = own.model, V = c.pos.constructor
  const ax = new V((tr.wheelPos[0][0] + tr.wheelPos[1][0]) / 2, tr.wheelPos[0][1], (tr.wheelPos[0][2] + tr.wheelPos[1][2]) / 2).applyQuaternion(own.root.quaternion).add(own.root.position)
  const cr = W.cradle(c.rig, tr.wheelPos[0][1], new V()).applyQuaternion(c.root.quaternion).add(c.root.position)
  return { d: ax.distanceTo(cr), x: own.root.position.x, z: own.root.position.z, kmh: c.speedKmh, fps: o.stats().fps, lift: W.state.lift.state, up: W.state.lift.up, load: !!W.state.load } })
const a0 = await onCradle()
let worst = a0.d
await p.keyboard.down('KeyW')
// (≈15 m then the brake: on the apron's track still — past it the ground is rough, a slope by the cliff)
for (let i = 0; i < 40; i++) { await sleep(120); const m = await onCradle(); if (m.d > 0.12) console.log('   off the cradle:', JSON.stringify(m)); worst = Math.max(worst, m.d); if (i === 8) await shot('3d_towing'); if (Math.hypot(m.x - a0.x, m.z - a0.z) > 15) break }
await p.keyboard.up('KeyW')
await p.keyboard.down('Space'); await until(() => Math.abs(window.__oth.car.speedKmh) < 1, null, 8000); await p.keyboard.up('Space')
await sleep(800)
const a1 = await onCradle()
const moved = Math.hypot(a1.x - a0.x, a1.z - a0.z)
check(moved > 10 && worst < 0.12, `towed ${moved.toFixed(1)} m, its axle in the cradle all the way (at most ${(worst * 100).toFixed(1)} cm off)`)

// ---------------------------------------------------------------------------------------------------- 4 let down, folded
console.log('\n— 4 · let down, folded —')
await key('KeyI')
check(await until(() => { const s = window.__oth.wrecker.state; return s.lift.state === 1 && !s.lift.busy && !s.load }, null, 8000), 'I: let down, let go')
st = await W()
check(!st.own.towed && (await p.evaluate(() => !!window.__oth.wrecker.own.solid)), 'our car on the ground, solid again')
await shot('4a_let_down')
// (driven off clear of it — in reach, I lifts it again — then folded)
await p.keyboard.down('KeyW'); await sleep(1000); await p.keyboard.up('KeyW')
await p.keyboard.down('Space'); await until(() => Math.abs(window.__oth.car.speedKmh) < 1, null, 8000); await p.keyboard.up('Space')
check(!(await W()).under, 'driven clear: nothing under the lift')
await key('KeyI')
check(await until(() => { const s = window.__oth.wrecker.state.lift; return s.state === 0 && !s.busy }, null, 9000), 'I: folded up')
await shot('4b_folded')

// ---------------------------------------------------------------------------------------------------- 5 by its back
console.log('\n— 5 · by its back —')
await key('KeyI')
await until(() => { const s = window.__oth.wrecker.state.lift; return s.state === 1 && !s.busy }, null, 8000)
await placeFor(1, 0.1)
await sleep(1500)
check(await until(() => window.__oth.wrecker.state.under?.end === 1, null, 8000), 'backed up to its back: under its back wheels')
await sleep(1000)
await key('KeyI')
check(await until(() => { const s = window.__oth.wrecker.state; return s.lift.state === 2 && !s.lift.busy && s.own.towed }, null, 8000), 'I: up by its back')
await p.keyboard.down('KeyW'); await sleep(3000); await shot('5_towed_by_its_back'); await p.keyboard.up('KeyW')
await sleep(1000)

// ---------------------------------------------------------------------------------------------------- 6 delivered
console.log('\n— 6 · delivered —')
await p.evaluate((name) => {
  const o = window.__oth, s = o.shops.list.find((q) => q.l.name === name), c = o.car
  // (the truck on the apron facing away from the door, its load trailing toward the circle)
  const at = o.shops.local(s, 0, 0, 16)
  c.physics.follow(at.x, at.z); c.placeAt(at.x, at.z, s.l.rot + Math.PI)
}, SHOP)
await sleep(2000)
// (backed onto the circle)
await p.keyboard.down('KeyS')
let inG = false
for (let i = 0; i < 80 && !inG; i++) { await sleep(150); inG = await p.evaluate(() => !!window.__oth.garage) }
await p.keyboard.up('KeyS')
check(inG, 'backed onto the circle with our car up: the garage opens')
await sleep(1500)
check(await p.evaluate((id) => window.__oth.car.id === id && !window.__oth.wrecker.state.driving && !window.__oth.wrecker.state.own, left.id), `in our ${left.id}, in the garage`)
await shot('6_in_the_garage')
st = await W()
check(st.bays.every((b) => b.home && !b.taken), 'the wrecker home again')
await p.keyboard.press('Escape')
await until(() => !window.__oth.garage, null, 15000)
await sleep(2500)

// ---------------------------------------------------------------------------------------------------- 7 back
console.log('\n— 7 · back in our own car —')
await p.evaluate(() => window.__oth.foot())
await until(() => window.__oth.hero.root.visible && window.__oth.hero.state === 'move' && !window.__oth.fuel.gate.cut, null, 15000)
const bay2 = (await W()).bays.find((b) => b.drawn && !b.covered)
check(!!bay2, 'a wrecker parked near to take again')
if (bay2) await p.evaluate((bay) => { const o = window.__oth, rc = o.wrecker.bays.find((b) => b.shop.l.id === bay.shop).rc, d = rc.driverSeat.door.applyQuaternion(rc.root.quaternion).add(rc.root.position); o.hero.shift(d.x - o.hero.pos.x, o.height(d.x, d.z) + 0.05 - o.hero.pos.y, d.z - o.hero.pos.z) }, bay2)
await sleep(500)
await p.evaluate(() => window.__oth.foot())
check(await until(() => window.__oth.car.id === 'wrecker' && !window.__oth.fuel.gate.onFoot && !window.__oth.fuel.gate.cut, null, 20000), 'a wrecker taken again')
await sleep(1500)
const w0 = await p.evaluate(() => ({ x: window.__oth.car.pos.x, z: window.__oth.car.pos.z }))
await p.keyboard.down('KeyW'); await sleep(2500)
const wGo = await p.evaluate(() => ({ kmh: window.__oth.car.speedKmh, x: window.__oth.car.pos.x, z: window.__oth.car.pos.z, held: window.__oth.car.held, parked: window.__oth.car.parked, onFoot: !!window.__oth.fuel.gate.onFoot, heroVis: window.__oth.hero.root.visible, heroState: window.__oth.hero.state, thr: window.__oth.car.sim?.controls?.throttle, dead: !!window.__oth.car.damage?.dead, tank: window.__oth.car.fuel, gear: window.__oth.car.gear, garage: !!window.__oth.garage,  paused: !!document.querySelector('.oh-menu, .oth-pause'), hasFocus: document.hasFocus() }))
// (2026-12-14: it stood still — the bay's own wrecker, shown again the frame after ours was taken, solid inside it;
//  then, 5 m out, the bay's own stood up again in our tail)
check(Math.hypot(wGo.x - w0.x, wGo.z - w0.z) > 6 && wGo.kmh > 8, `taken again, it drives: ${Math.hypot(wGo.x - w0.x, wGo.z - w0.z).toFixed(1)} m in 2.5 s, ${wGo.kmh.toFixed(0)} km/h`)
await p.keyboard.up('KeyW')
await p.keyboard.down('Space'); await until(() => Math.abs(window.__oth.car.speedKmh) < 1, null, 8000); await sleep(400); await p.keyboard.up('Space')
const wAt = await p.evaluate(() => ({ x: window.__oth.car.pos.x, z: window.__oth.car.pos.z }))
await p.evaluate(() => window.__oth.foot())
await until(() => window.__oth.hero.root.visible && window.__oth.hero.state === 'move' && !window.__oth.fuel.gate.cut, null, 15000)
await p.evaluate(() => { const o = window.__oth, rc = o.wrecker.own.rc, d = rc.driverSeat.door.applyQuaternion(rc.root.quaternion).add(rc.root.position), f = new d.constructor(0, 0, -1).applyQuaternion(rc.root.quaternion), h = Math.atan2(-f.x, -f.z); o.hero.shift(d.x - o.hero.pos.x, o.height(d.x, d.z) + 0.05 - o.hero.pos.y, d.z - o.hero.pos.z) })
await sleep(500)
const pr2 = await p.evaluate(() => window.__oth.wrecker.action())
check(/^Get in your /.test(pr2 ?? ''), `by our car's door: "${pr2}"`)
await p.evaluate(() => window.__oth.foot())
check(await until((id) => window.__oth.car.id === id && !window.__oth.fuel.gate.onFoot && !window.__oth.fuel.gate.cut, left.id, 20000), `F: back in our ${left.id}`)
st = await W()
const lw = st.bays.find((b) => !b.home)
// (HOME AT ONCE since 2026-12-13 — Wrecker.back: left out there it stood in our game only, every other game had it in
//  its bay; before it: left where we left it, home once we were 250 m off)
void lw; void wAt
check(st.bays.every((b) => b.home && !b.taken), 'the wrecker home at once, its bay free to take')
await shot('7_back_in_ours')
// (250 m off: home)
await p.evaluate(() => { const o = window.__oth, c = o.car, x = c.pos.x + 300, z = c.pos.z; c.physics.follow(x, z); c.placeAt(x, z, 0) })
await sleep(1500)
check((await W()).bays.every((b) => b.home), '300 m off: it went home')

// ---------------------------------------------------------------------------------------------------- 8 the save
console.log('\n— 8 · the save, errors —')
const saved = await p.evaluate(() => { try { return JSON.parse(localStorage.getItem('overhill.progress.v1') ?? 'null') } catch { return null } })
check(!saved || saved.car !== 'wrecker', `the save never names the wrecker our car (${saved?.car ?? 'no save — ?save=0'})`)
check(errs.length === 0, `no errors (${errs.length})`)
console.log(ok ? '\nALL PASS' : '\nSOME FAILED')
await b.close()
process.exit(ok ? 0 : 1)
