// THE COMPANION (oth/Companion.ts): solo play, the game started in the car — he's in the passenger seat; out (F) — he
// gets out on his side; back in (F) — he gets in with you; out again, he's put 25 m away and you get in and drive off —
// he gets into his own car and follows along your way; you stop and get out — he pulls up and gets out; you walk and
// run — he keeps up beside you. Screenshots of each: <outdir>/comp_*.png
//   node scripts/harness/companion.mjs <outdir>    env: PORT (5200), TIER (high)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const out = process.argv[2] ?? 'compshots'
fs.mkdirSync(out, { recursive: true })
const PORT = process.env.PORT || 5200, BASE = `http://localhost:${PORT}`
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const W = 1280, H = 720
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (c, what) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${what}`); if (!c) ok = false }
const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: [`--use-angle=${ANGLE}`, '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', `--window-size=${W},${H}`, '--mute-audio'], defaultViewport: { width: W, height: H } })
const page = await browser.newPage()
const errs = []
page.on('pageerror', (e) => { errs.push(e.message); console.log('[pageerror]', e.message) })
page.on('console', (m) => { if (m.type() === 'error') { errs.push(m.text().slice(0, 200)); console.log('[console]', m.text().slice(0, 300)) } })
await page.goto(`${BASE}/?tier=${process.env.TIER || 'high'}&hour=11&time=0&save=0&dpr=fixed&companion=friend${process.env.Q ? `&${process.env.Q}` : ''}`, { waitUntil: 'load' })
await page.waitForFunction(() => window.__oth?.ready, { timeout: 120_000, polling: 250 })
await sleep(3000)

const look = () => page.evaluate(() => {
  const o = window.__oth, c = o.companion, p = c.hero.pos
  return { mode: c.mode, at: [p.x, p.y, p.z].map((v) => +v.toFixed(1)), onFoot: o.onFoot }
})
const dist = () => page.evaluate(() => {
  const o = window.__oth, l = o.companion.list[0], y = o.youPos()
  return l ? Math.hypot(l.x - y.x, l.z - y.z) : -1
})
// (out: on foot and free to move again — the climb out and the turn along the car done; in: seated)
const footIs = async (v, s = 25) => { for (let i = 0; i < s * 4 && !(await page.evaluate((v) => { const o = window.__oth; return o.onFoot === v && (!v || o.hero.state === 'move') }, v)); i++) await sleep(250); await sleep(v ? 1500 : 600) }
const until = async (mode, s = 15) => { for (let i = 0; i < s * 2 && (await look()).mode !== mode; i++) await sleep(500); return look() }
const key = async (code, ms = 120) => { await page.keyboard.down(code); await sleep(ms); await page.keyboard.up(code) }
const hold = async (codes, ms) => { for (const c of codes) await page.keyboard.down(c); await sleep(ms); for (const c of codes) await page.keyboard.up(c) }
const shot = (n) => page.screenshot({ path: `${out}/comp_${n}.png` })
/** A still from beside (side m to your right, back m behind, up m), then back to play. */
const aside = async (n, side, back, up, yawOff = 0) => {
  await page.evaluate((side, back, up, yawOff) => {
    const o = window.__oth, y = o.youPos(), h = o.youHeading()
    const x = y.x + Math.sin(h) * back + Math.cos(h) * side, z = y.z + Math.cos(h) * back - Math.sin(h) * side
    const yaw = Math.atan2(-(y.x - x), -(y.z - z)) + yawOff
    o.view(x, z, up, yaw, -0.25)
  }, side, back, up, yawOff)
  await sleep(1200)
  await shot(n)
  await page.evaluate(() => window.__oth.drive(true))
  await sleep(300)
}

let s = await look()
console.log('start', JSON.stringify(s))
check(s.mode === 'passenger', 'starts in your passenger seat')
await aside('1_passenger_side', 6, 0, 2.2)

await key('KeyF'); await footIs(true); await sleep(1500)
s = await look(); console.log('out', JSON.stringify(s))
check(s.onFoot && s.mode === 'foot', 'gets out with you')
await shot('2_out')

await key('KeyF'); await footIs(false)
s = await until('passenger')
console.log('back in', JSON.stringify(s))
check(!s.onFoot && s.mode === 'passenger', 'he gets back in with you')

// out, he's put 25 m away; in again at once and drive off: he takes his own car
await key('KeyF'); await footIs(true); await sleep(1500)
await page.evaluate(() => { const o = window.__oth, y = o.youPos(); o.companion.standAt(y.x + 20, y.z + 15) })
await key('KeyF'); await footIs(false)
s = await look(); console.log('drive off', JSON.stringify(s))
check(!s.onFoot, 'you are in the car')
await hold(['KeyW'], 2000)
s = await until('car', 20)
check(s.mode === 'car', `he takes his own car (${s.mode})`)
const trace = []
await page.keyboard.down('KeyW')
for (let i = 0; i < 28; i++) { await sleep(500); trace.push(await page.evaluate(() => { const o = window.__oth, c = o.companion, n = c.ss.length, y = o.youPos(); return [+Math.hypot(c.carP.x - y.x, c.carP.z - y.z).toFixed(1), n ? +(c.ss[n - 1] + Math.hypot(y.x - c.xs[n - 1], y.z - c.zs[n - 1]) - c.arc).toFixed(1) : null, +o.car.speedKmh.toFixed(0), +c.carSpeed.toFixed(1), +c.joinK.toFixed(2), c.onYou ? 1 : 0, c.knocks ? c.knocks.n : 0, c.sim ? +c.sim.speed.toFixed(1) : null, c.knockT ? +c.knockT.toFixed(1) : 0, c.helped ?? 0] })) }
if (process.env.TRACE) console.log('   trace [d, arcGap, yourKmh, hisPace, joinK, onYou, knocks, simSpeed, knockT]:', JSON.stringify(trace))
await page.keyboard.up('KeyW')
const dDrive = await dist()
if (!(dDrive > 9 && dDrive < 80)) console.log('   (trace [d, arcGap, yourKmh, hisSpeed, joinK, onYou]:', JSON.stringify(trace), ')')
// (2026-12-03 — "his car 2.1 m behind" once in ~25 runs: YOUR car, W held and nothing else, knocked aside by something
//  on the way, turned and drove back INTO his — stopped, as he should, the moment you came within 10 m; along your way
//  he was 17–29 m behind all along (the trace). So: near you is right if it was you that came to him)
const along = trace[trace.length - 1][1], hisNow = trace[trace.length - 1][3]
console.log('after driving 14 s: his car', dDrive.toFixed(1), 'm behind')
if (!(dDrive > 9 && dDrive < 80)) console.log('   (his car:', JSON.stringify(await page.evaluate(() => { const o = window.__oth, c = o.companion, n = c.ss.length, y = o.youPos(); return { mode: c.mode, arc: +c.arc.toFixed(1), wayEnd: n ? +c.ss[n - 1].toFixed(1) : null, n, last: n ? [+c.xs[n - 1].toFixed(1), +c.zs[n - 1].toFixed(1)] : null, you: [+y.x.toFixed(1), +y.z.toFixed(1)], car: [+c.carP.x.toFixed(1), +c.carP.z.toFixed(1)], speed: +c.carSpeed.toFixed(2), yours: +o.car.speedKmh.toFixed(1), joinK: +c.joinK.toFixed(2), onYou: c.onYou, offWay: c.offWay, holdCar: c.holdCar } })), ')')
check(dDrive < 80 && (dDrive > 5 || (along >= 10 && hisNow < 0.5)), `his car follows (${dDrive.toFixed(1)} m off, ${along} m back along your way)`)
const carUp = await page.evaluate(() => { const o = window.__oth, c = o.companion; return { over: c.carP.y - o.height(c.carP.x, c.carP.z), seen: c.car.root.visible } })
check(carUp.over > -0.5 && carUp.over < 2.5, `his car is on the ground (${carUp.over.toFixed(2)} m over it)`)
await shot('3_driving')
await aside('4_follow_above', 0, 30, 14)
await hold(['KeyS'], 2500); await sleep(3500)
await aside('5_stopped_above', 0, 24, 10)
// (out — asked again till he is: a car knocked about on the way — car damage — may still be rolling at the first asking)
for (let i = 0; i < 8; i++) { await key('KeyF'); await sleep(900); if (await page.evaluate(() => window.__oth.onFoot)) break; await hold(['Space'], 1200) }
await footIs(true)
s = await until('foot', 15)
console.log('stopped', JSON.stringify(s))
if (s.mode !== 'foot') console.log('   (not out:', JSON.stringify(await page.evaluate(() => { const o = window.__oth, c = o.companion, d = o.car.damage, h = c.car.damage; return { youOnFoot: o.onFoot, kmh: Math.round(o.car.speedKmh), his: { mode: c.mode, speed: +c.carSpeed.toFixed(2), sim: c.sim ? +c.sim.speed.toFixed(2) : null, knockT: +(c.knockT ?? 0).toFixed(2), knocks: c.knocks?.n, helped: c.helped, scriptT: +(c.scriptT ?? 0).toFixed(1), up: +(1 - 2 * (c.carQ.x ** 2 + c.carQ.z ** 2)).toFixed(2), joinK: +c.joinK.toFixed(2), d: +Math.hypot(c.carP.x - o.car.pos.x, c.carP.z - o.car.pos.z).toFixed(1) }, yours: d ? { engine: Math.round(d.engine), bend: d.wheels.map((w) => +(w.bend * 57.3).toFixed(1)), up: +(1 - 2 * (o.car.root.quaternion.x ** 2 + o.car.root.quaternion.z ** 2)).toFixed(2) } : null, hisCar: h ? { engine: Math.round(h.engine), drive: +h.drive.toFixed(2) } : null } })), ')')
check(s.mode === 'foot', 'he pulls up and gets out of his car')
await sleep(4000)

// walk 5 s, run 6 s: he keeps up beside you
await hold(['KeyW', 'ControlLeft'], 5000)
await aside('6_walk_side', 4, -4, 1.8, 0.4)
await hold(['KeyW'], 6000)
const dRun = await dist()
console.log('after running: he is', dRun.toFixed(1), 'm from you')
if (!(dRun > 0 && dRun < 12)) console.log('   (he:', JSON.stringify(await look()), JSON.stringify(await page.evaluate(() => { const o = window.__oth, c = o.companion; return { you: o.hero?.root?.position?.toArray?.().map((v) => +v.toFixed(1)), st: c.hero.state, moving: c.moving, real: +(+c.real).toFixed(2), stuckT: +(+c.stuckT).toFixed(2), detours: c.detours, detourT: +(+c.detourT).toFixed(2), steer: c.hero.steer && { x: +c.hero.steer.x.toFixed(2), z: +c.hero.steer.z.toFixed(2), pace: c.hero.steer.pace }, carOn: c.carOn, car: [c.carP.x, c.carP.y, c.carP.z].map((v) => +v.toFixed(1)), carYaw: +c.carYaw.toFixed(2), down: c.hero.isDown, seated: c.hero.seated } })), ')')
check(dRun > 0 && dRun < 12, 'keeps up on foot (within 12 m)')
await sleep(2500)
const dStop = await dist()
if (!(dStop < 5)) console.log('   (he:', JSON.stringify(await look()), JSON.stringify(await page.evaluate(() => { const c = window.__oth.companion; return { st: c.hero.state, moving: c.moving, real: +(+c.real).toFixed(2), stuckT: +(+c.stuckT).toFixed(2), detours: c.detours, steer: c.hero.steer && { pace: c.hero.steer.pace }, ctrl: c.hero.control, seated: c.hero.seated } })), ')')
check(dStop < 5, `stops beside you (${dStop.toFixed(1)} m)`)
await shot('7_beside')

check(errs.length === 0, `no page errors (${errs.length})`)
await browser.close()
console.log(ok ? 'ALL PASS' : 'SOME FAILED')
process.exit(ok ? 0 : 1)
