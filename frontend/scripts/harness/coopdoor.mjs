// coopdoor.mjs [outDir] — ANOTHER PLAYER GETTING IN AND OUT OF THEIR CAR, AS SEEN (2026-12-12 — the user: "A gets out
// of his car, then gets in: on his screen the animation shows, on B's it doesn't. Also sometimes A disappears" —
// docs/PLAN_fuel_chute.md §1, §2). Two players in a room; Ravi on foot 7 m off Asha's driver's door, watching. Asha
// gets out and in again, three times (F — the walk to the door, then the clip). On Ravi's screen, sampled every frame:
//   - her walker plays the car's clip (car_exit / car_enter) at her driver's door, and the door swings open with it
//   - she is never drawn nowhere: her walker or her car with her in it, every frame
//   - after in: sat at its wheel; after out: stood on foot by it
// Then her CAR CHANGED while Ravi watches (a model his screen hasn't loaded): never drawn nowhere meanwhile.
// Needs the server (cd backend && cargo run --release) and the dev server.   env: PORT (5200), CAR (Asha's car), CAR2
// (the one she changes to — scoutling)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const dir = process.argv[2] || 'vg/coopdoor'
fs.mkdirSync(dir, { recursive: true })
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const BASE = `http://localhost:${process.env.PORT || 5200}`
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (c, w) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${w}`); if (!c) ok = false; return c }
const api = async (method, path, body, token) => { const r = await fetch(BASE + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined }); const j = await r.json().catch(() => null); if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${JSON.stringify(j)}`); return j }
const browsers = [], errs = []
const direct = async (acct, id, who, car) => {
  const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 240000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--window-size=960,540', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], defaultViewport: { width: 960, height: 540 } })
  browsers.push(b)
  const p = await b.newPage()
  p.on('pageerror', (e) => { if (!/AudioContext/.test(e.message)) errs.push(`[${who}] ${e.message}`) })
  await p.evaluateOnNewDocument((a) => localStorage.setItem('overhill.player.v1', JSON.stringify(a)), acct)
  await p.goto(`${BASE}/?coop=${id}&tier=low&save=0&hour=14&sound=0&tips=0&tour=0&solorace=0&events=0${car ? `&car=${car}` : ''}`, { waitUntil: 'load' })
  await p.waitForFunction(() => window.__oth?.ready && window.__oth.coop && !window.__oth.coop.session.closed, { timeout: 240000, polling: 500 })
  await sleep(2500)
  return p
}
const asha = await api('POST', '/v1/players', { name: 'Asha' }), ravi = await api('POST', '/v1/players', { name: 'Ravi' })
const W = await api('POST', '/v1/worlds', { name: 'Door test', visibility: 'invite' }, asha.token)
await api('POST', '/v1/worlds/join', { code: W.code }, ravi.token)
const A = await direct(asha, W.id, 'Asha', process.env.CAR), R = await direct(ravi, W.id, 'Ravi')
const sidA = await A.evaluate(() => window.__oth.coop.session.me.sid)
// (both cars down to the bays by the lake: flat grass — Asha's here, Ravi's 30 m on)
{
  const CAR = { x: -438.3, z: -1261.8, h: -1.919 }, F = [-Math.sin(CAR.h), -Math.cos(CAR.h)], RR = [-F[1], F[0]]
  for (const [P, k] of [[A, 36], [R, 66]]) {
    const b = { x: CAR.x + F[0] * k + RR[0] * 8, z: CAR.z + F[1] * k + RR[1] * 8, h: CAR.h + Math.PI / 2 }
    await P.evaluate((b) => { const o = window.__oth; o.car.physics.follow(b.x, b.z); o.car.sim.place(b.x, o.height(b.x, b.z) + 0.6, b.z, b.h) }, b)
  }
  await sleep(6000)
}
// Ravi out, set 7 m off Asha's driver's side (her car's left), facing it
await R.evaluate(() => window.__oth.foot()); await R.waitForFunction(() => window.__oth.onFoot, { timeout: 20000 })
await sleep(1500)
const stand = await R.evaluate((sid) => {
  const o = window.__oth, a = o.coop.remotes.avatars.get(sid), r = a.car.root, q = r.quaternion
  const rx = 1 - 2 * (q.y * q.y + q.z * q.z), rz = 2 * (q.x * q.z - q.w * q.y)
  const x = r.position.x - rx * 7, z = r.position.z - rz * 7
  o.hero.appear(x, z, Math.atan2(-(r.position.x - x), -(r.position.z - z))); o.footCam()
  // (the camera held at his eyes, on her car — what he sees)
  o.camAt([x, o.height(x, z) + 1.7, z, r.position.x, r.position.y + 0.8, r.position.z])
  return { x, z, car: a.car.id }
}, sidA)
console.log(`Ravi watches Asha's ${stand.car} from 7 m off its driver's side`)
await sleep(2000)
// (on Ravi's screen, every frame: how Asha is drawn)
await R.evaluate((sid) => {
  window.__seen = []
  const f = () => {
    const o = window.__oth, a = o.coop.remotes.avatars.get(sid), h = a?.hero, c = a?.car
    if (a) {
      let door = 0; const ds = c?.doorSet; if (ds) for (const v of ds.open) door = Math.max(door, v)
      const carOn = !!c?.root.userData.on && !!c?.model && c.root.visible !== false
      const sat = !!h && h.seated && !!c && h.sittingIn(c.root)
      // (drawn: her walker shown — on foot, at the door, or sat in her car drawn)
      const drawn = !!h && h.visible && (!h.seated || carOn)
      window.__seen.push({ t: performance.now(), kind: a.kind, way: a.doorWas, move: !!a.move, clip: h?.cur?.clip.name ?? '', drawn, door, sat, carOn, x: h?.pos.x ?? NaN, z: h?.pos.z ?? NaN })
    }
    requestAnimationFrame(f)
  }
  requestAnimationFrame(f)
}, sidA)
const take = () => R.evaluate(() => window.__seen.splice(0))
const seat = () => R.evaluate((sid) => { const a = window.__oth.coop.remotes.avatars.get(sid), r = a.car.root; return { x: r.position.x, z: r.position.z } }, sidA)
let shot = 0
for (let n = 1; n <= 3; n++) {
  // OUT
  await take()
  await A.evaluate(() => window.__oth.foot())
  if (process.env.DBG) for (let i = 0; i < 30; i++) { await sleep(100); console.log(JSON.stringify(await R.evaluate((sid) => { const a = window.__oth.coop.remotes.avatars.get(sid), h = a.hero, m = a.move; return { k: a.kind, way: a.doorWas, end: a.doorEnded, mv: m ? { way: m.way, done: m.done, door: m.spot.door, clip: m.clip } : null, st: h.state, clip: h.cur?.clip.name, p: +h.progress.toFixed(2), open: a.car.doorSet?.open.map((v) => +v.toFixed(2)), vis: h.visible, iv: a.inView, cd: +a.camDist.toFixed(1), adt: +a.animDt.toFixed(2) } }, sidA))) }
  await sleep(900); if (n === 1) await R.screenshot({ path: `${dir}/out_mid.png` })
  await R.waitForFunction((sid) => window.__oth.coop.remotes.avatars.get(sid).kind === 0, { timeout: 8000, polling: 50 }, sidA).catch(() => {})
  await sleep(400)
  let s = await take()
  const c = await seat()
  const outClip = s.some((e) => e.clip === 'car_exit' && e.move), outDoor = Math.max(...s.map((e) => e.door)), hidden = s.filter((e) => !e.drawn).length
  const far = Math.max(...s.filter((e) => e.move).map((e) => Math.hypot(e.x - c.x, e.z - c.z)), 0)
  console.log(`out #${n}: ${s.length} frames — kinds ${[...new Set(s.map((e) => e.kind))].join(',')}, the clip ${outClip ? 'car_exit' : 'NOT played'}, the door ${outDoor.toFixed(2)}, undrawn ${hidden}, the walker ≤ ${far.toFixed(1)} m from the car`)
  check(outClip, `out #${n}: Ravi sees her climb out (car_exit at her door)`)
  check(outDoor > 0.5, `out #${n}: her door swings open on Ravi's screen (${outDoor.toFixed(2)})`)
  check(hidden === 0, `out #${n}: never drawn nowhere (${hidden} frames undrawn)`)
  check(far < 3.5, `out #${n}: the clip played at her car (${far.toFixed(1)} m)`)
  const last = s[s.length - 1]
  check(last && last.kind === 0 && !last.sat && last.drawn, `out #${n}: then on foot beside it`)
  await sleep(1200)
  // IN (the walk to the door, then the clip)
  await take()
  await A.evaluate(() => window.__oth.foot())
  await sleep(1800); if (n === 1) await R.screenshot({ path: `${dir}/in_mid.png` })
  await sleep(2700)
  s = await take()
  const inClip = s.some((e) => e.clip === 'car_enter' && e.move), inDoor = Math.max(...s.map((e) => e.door)), hid2 = s.filter((e) => !e.drawn).length
  const pop = s.findIndex((e) => e.sat)
  console.log(`in #${n}: ${s.length} frames — kinds ${[...new Set(s.map((e) => e.kind))].join(',')}, the clip ${inClip ? 'car_enter' : 'NOT played'}, the door ${inDoor.toFixed(2)}, undrawn ${hid2}, sat from frame ${pop}`)
  check(inClip, `in #${n}: Ravi sees her climb in (car_enter at her door)`)
  check(inDoor > 0.5, `in #${n}: her door swings open on Ravi's screen (${inDoor.toFixed(2)})`)
  check(hid2 === 0, `in #${n}: never drawn nowhere (${hid2} frames undrawn)`)
  const end = s[s.length - 1]
  check(end && end.sat && end.drawn, `in #${n}: then sat at its wheel`)
  if (n === 1) await R.screenshot({ path: `${dir}/in_end.png` })
  shot++
}
// LOOKED AWAY while she gets out (2026-12-12: a door's clip out of view was frozen on its first frame — a passenger
// or a driver getting out stayed sat inside the car, drawn nowhere, till looked at again): turned back, she's on foot
// (out of his view: the walker as culled — held so, as if he had turned his back)
await R.evaluate((sid) => { const a = window.__oth.coop.remotes.avatars.get(sid); Object.defineProperty(a, 'inView', { get: () => false, set: () => {}, configurable: true }) }, sidA)
await sleep(300)
const away = await R.evaluate((sid) => window.__oth.coop.remotes.avatars.get(sid).inView, sidA)
await A.evaluate(() => window.__oth.foot())
await sleep(6000)
const late = await R.evaluate((sid) => { const a = window.__oth.coop.remotes.avatars.get(sid); return { kind: a.kind, move: !!a.move, seated: a.hero.seated, state: a.hero.state } }, sidA)
await R.evaluate((sid) => { const a = window.__oth.coop.remotes.avatars.get(sid); delete a.inView; a.inView = true }, sidA)
console.log(`looked away (her walker in view: ${away}) while she got out: then ${JSON.stringify(late)}`)
check(!away, 'Ravi looked away')
check(late.kind === 0 && !late.move && !late.seated, 'her clip out played out of his view: on foot by her car, not left sat in it')
await A.evaluate(() => window.__oth.foot())
await sleep(4500)
// HER CAR CHANGED (a model Ravi's screen hasn't loaded) — at the wheel, then on foot
for (const id of [process.env.CAR2 || 'scoutling', process.env.CAR3 || 'sierra']) {
  await take()
  await A.evaluate(async (id) => { await window.__oth.car.setCar(id) }, id)
  await sleep(5000)
  const s = await take(), hid = s.filter((e) => !e.drawn).length
  const now = await R.evaluate((sid) => window.__oth.coop.remotes.avatars.get(sid).car.id, sidA)
  console.log(`her car changed to ${id}: Ravi's screen draws ${now}; ${hid} of ${s.length} frames undrawn`)
  check(now === id, `Ravi's screen has her new car (${now})`)
  check(hid === 0, `never drawn nowhere while her new car loads (${hid} frames)`)
}
await R.screenshot({ path: `${dir}/after_change.png` })
check(errs.length === 0, errs.length ? `errors: ${errs.slice(0, 3).join(' | ')}` : 'no page errors')
for (const b of browsers) await b.close()
console.log(ok ? 'ALL PASS' : 'SOME FAILED')
process.exit(ok ? 0 : 1)
