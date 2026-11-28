// hostpaint.mjs [outDir] — CO-OP AS ONE (2026-11-28 — the user: "car colour is different for each user; one saw the
// other inside the car in first person, the other didn't; only the host should change the time and weather; sync
// issues"): two players, A (the world's owner) and B —
//   the paint: A's garage colour on A's car, the same on B's screen (and B's car, its own colour, the same on A's);
//   the driver: B sees A at the wheel of A's car, from outside and from the seat beside him in first person;
//   the host: A's ONLINE says A hosts; B pressing G / Shift + G changes nothing (told why), A's G changes both skies;
//   the speed: A's car standing, B reads it as still (it read 0–6 m/s from one pose to the next), and gets out at once.
// Needs the server and the dev server.   env: PORT (5200)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const out = process.argv[2] ?? 'hostpaint'
fs.mkdirSync(out, { recursive: true })
const BASE = `http://localhost:${process.env.PORT || 5200}`
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (c, what) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${what}`); if (!c) ok = false; return c }
const api = async (m, p, body, tok) => { const r = await fetch(BASE + p, { method: m, headers: { 'content-type': 'application/json', ...(tok ? { authorization: `Bearer ${tok}` } : {}) }, body: body ? JSON.stringify(body) : undefined }); return r.json() }
const acc = [await api('POST', '/v1/players', { name: 'Asha' }), await api('POST', '/v1/players', { name: 'Ravi' })]
const W = await api('POST', '/v1/worlds', { name: 'Host and paint' }, acc[0].token)
await api('POST', '/v1/worlds/join', { code: W.code }, acc[1].token)
const pages = [], browsers = [], errs = []
for (const a of acc) {
  const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 240000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--window-size=960,540', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], defaultViewport: { width: 960, height: 540 } })
  browsers.push(b)
  const p = await b.newPage()
  p.on('pageerror', (e) => { if (!/AudioContext/.test(e.message)) { errs.push(e.message); console.log(`[${a.name} err]`, e.message) } })
  await p.evaluateOnNewDocument((x) => localStorage.setItem('overhill.player.v1', JSON.stringify(x)), a)
  await p.goto(`${BASE}/?coop=${W.id}&tier=high&save=0&hour=11`, { waitUntil: 'load' })
  pages.push(p)
}
for (const p of pages) await p.waitForFunction(() => window.__oth?.ready && window.__oth.coop, { timeout: 240000, polling: 500 })
await sleep(5000)
const [A, B] = pages

// ---- the paint
await A.evaluate(() => window.__oth.car.setPaint('#2f7fb8'))
await B.evaluate(() => window.__oth.car.setPaint('#d9a227'))
await sleep(1500)
const hex = (c) => '#' + [c.r, c.g, c.b].map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('')
const paintOf = (p) => p.evaluate(() => { const c = window.__oth.coop.remotes, a = [...c.avatars.values()][0]; const k = a.car.paintColor; return { r: k.r, g: k.g, b: k.b } })
const ownOf = (p) => p.evaluate(() => { const k = window.__oth.car.paintColor; return { r: k.r, g: k.g, b: k.b } })
const [aOwn, bOwn, bSeesA, aSeesB] = [hex(await ownOf(A)), hex(await ownOf(B)), hex(await paintOf(B)), hex(await paintOf(A))]
check(aOwn === bSeesA, `A's car: ${aOwn} in A's game, ${bSeesA} in B's`)
check(bOwn === aSeesB, `B's car: ${bOwn} in B's game, ${aSeesB} in A's`)

// ---- the driver at the wheel, seen by B
const car = await A.evaluate(() => { const c = window.__oth.car; return { x: c.pos.x, y: c.pos.y, z: c.pos.z, h: c.sim.heading } })
const W2 = (lx, ly, lz) => [car.x + lx * Math.cos(car.h) + lz * Math.sin(car.h), car.y + ly, car.z - lx * Math.sin(car.h) + lz * Math.cos(car.h)]
const drv = await B.evaluate(() => { const a = [...window.__oth.coop.remotes.avatars.values()][0]; return { seated: !!a.hero?.seated, visible: !!a.hero?.visible, inCar: a.hero ? a.hero.sittingIn(a.car.root) : false } })
check(drv.seated && drv.inCar, `B sees A at the wheel of A's car (${JSON.stringify(drv)})`)
await B.evaluate((c) => window.__oth.camAt(c), [...W2(-4.2, 1.5, -1.0), ...W2(0, 1.0, 0)]); await sleep(600)
await B.screenshot({ path: `${out}/1_B_sees_A_driving.png` })
await B.evaluate(() => window.__oth.camAt())

// ---- B into A's car, first person
await B.evaluate(() => window.__oth.foot())
await B.waitForFunction(() => window.__oth.onFoot && window.__oth.hero.state === 'move', { timeout: 20000, polling: 200 })
await B.evaluate((c) => { window.__oth.hero.appear(c.x + Math.cos(c.h) * 3.2, c.z - Math.sin(c.h) * 3.2, c.h + Math.PI / 2); window.__oth.footCam() }, car)
await sleep(1200)
await B.bringToFront()
await B.evaluate(() => window.__oth.foot())
await B.waitForFunction(() => window.__oth.passenger?.phase === 'seated', { timeout: 20000, polling: 100 }).catch(() => {})
check((await B.evaluate(() => window.__oth.passenger?.phase)) === 'seated', 'B sat in A\'s car')
await sleep(800)
await B.screenshot({ path: `${out}/2_B_passenger_third.png` })
await B.keyboard.press('KeyV'); await sleep(900)
const fp = await B.evaluate(() => ({ near: window.__oth.camera?.near, head: window.__oth.hero.hideHead }))
check(fp.head === true, `B in first person in the seat: own head out of the view (${JSON.stringify(fp)})`)
await B.screenshot({ path: `${out}/3_B_passenger_fpp_ahead.png` })
// (looking at the driver: the view turned left)
await B.evaluate(() => window.__oth.lookFrom(1.05, -0.12)); await sleep(500)
await B.screenshot({ path: `${out}/3b_B_passenger_fpp_sees_driver.png` })
await B.evaluate(() => window.__oth.lookFrom(0, 0))
await A.bringToFront()
await A.keyboard.press('KeyV'); await sleep(900)
await A.screenshot({ path: `${out}/4_A_driver_fpp.png` })
await A.keyboard.press('KeyV'); await sleep(400)

// ---- the drive: A drives off and stops; B's reading of the car's speed; out at once
await hold(A, ['KeyW'], 3000)
await A.keyboard.down('Space')
await A.waitForFunction(() => Math.abs(window.__oth.car.speedKmh) < 1, { timeout: 15000, polling: 100 }).catch(() => {})
await A.keyboard.up('Space')
await sleep(1200)
await B.bringToFront()
await B.screenshot({ path: `${out}/5_B_passenger_fpp_after_drive.png` })
const sp = []
for (let i = 0; i < 20; i++) { sp.push(await B.evaluate(() => [...window.__oth.coop.remotes.avatars.values()][0].car.speedNow)); await sleep(100) }
const aK = await A.evaluate(() => Math.abs(window.__oth.car.speedKmh) / 3.6)
if (process.env.DUMP || Math.max(...sp) >= 1.5) console.log('   speeds', sp.map((v) => v.toFixed(2)).join(' '), '\n   poses', JSON.stringify(await B.evaluate(() => { const r = [...window.__oth.coop.session.remotes.values()][0]; return [...r.tracks.get(0).s].slice(-16).map((x) => [+x.tick.toFixed(2), +x.p[0].toFixed(3), +x.p[2].toFixed(3), x.kind]) })))
check(Math.max(...sp) < 1.5, `A's car standing (${aK.toFixed(2)} m/s in A's game): B reads at most ${Math.max(...sp).toFixed(2)} m/s`)
await B.keyboard.press('KeyV'); await sleep(300)
await B.evaluate(() => window.__oth.foot())
await sleep(500)
check((await B.evaluate(() => window.__oth.passenger?.phase ?? 'out')) === 'out', `B's F: getting out at once (${await B.evaluate(() => document.querySelector('.oth-toast')?.textContent)})`)
await B.waitForFunction(() => !window.__oth.passenger, { timeout: 15000, polling: 100 }).catch(() => {})

// ---- the host
const hourOf = (p) => p.evaluate(() => window.__oth.atmos.hourAsked)
const oA = await A.evaluate(() => window.__oth.online())
check(oA.players.find((p) => p.you)?.host === true && !oA.players.find((p) => !p.you)?.host, 'A (the owner) hosts — ONLINE says so')
const oB = await B.evaluate(() => window.__oth.online())
check(oB.players.find((p) => !p.you)?.host === true, 'B\'s ONLINE: Asha hosts')
const h0 = [await hourOf(A), await hourOf(B)]
await B.bringToFront(); await B.keyboard.press('KeyG'); await sleep(300)
const tB = await B.evaluate(() => document.querySelector('.oth-toast')?.textContent)
await B.keyboard.down('ShiftLeft'); await B.keyboard.press('KeyG'); await B.keyboard.up('ShiftLeft')
await sleep(2500)
const h1 = [await hourOf(A), await hourOf(B)]
check(Math.abs(h1[0] - h0[0]) < 0.3 && Math.abs(h1[1] - h0[1]) < 0.3, `B (a guest) pressed G: the hour stays (${h0.map((h) => h.toFixed(2))} → ${h1.map((h) => h.toFixed(2))}) — "${tB}"`)
await A.bringToFront(); await A.keyboard.press('KeyG')
await sleep(6000)
const h2 = [await hourOf(A), await hourOf(B)]
check(Math.abs(h2[0] - h0[0]) > 1 && Math.abs(h2[0] - h2[1]) < 0.3, `A (the host) pressed G: both run to the same hour (${h2.map((h) => h.toFixed(2))})`)
await B.screenshot({ path: `${out}/6_B_after_host_G.png` })
check(errs.length === 0, `no page errors (${errs.length})`)
console.log(ok ? 'host and paint: all good' : 'host and paint: FAILED')
for (const b of browsers) await b.close()
async function hold(p, keys, ms) { for (const k of keys) await p.keyboard.down(k); await sleep(ms); for (const k of keys) await p.keyboard.up(k) }
