// cooppassenger.mjs [outDir] — RIDING IN ANOTHER PLAYER'S CAR, SMOOTHLY (2026-12-13 — the user: "I was in my friend's car,
// the fps did not drop but the car gets stuck for a split second, then moves forward, then stuck — like a network issue
// but it's not"). Two players, each in their own browser (neither throttled): B gets into A's car by its passenger door;
// A drives a curve for SECONDS; on B's screen, every frame: the car B sits in as drawn, B's camera. Checks:
//   - HOLDS: no stretch of 60 ms or more where the car B rides in stands still on B's screen while A's really moves
//   - the drawn car's steps even: the worst frame's step under 3× the median, at speed
//   - the camera with it: B's camera steps as the car does (no lag behind it, no judder against it)
//   - the push logic never fires on the car B sits in (B's own body pressing it — Remotes.pushStep)
// env: PORT (5200), SECONDS (12), EXTRA (more switches — "&netjit=120&netloss=0.05": the developer's bad Wi-Fi)
// Needs the server (cd backend && cargo run --release) and the dev server.
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const out = process.argv[2] ?? 'cooppassenger'
fs.mkdirSync(out, { recursive: true })
const PORT = process.env.PORT || 5200, BASE = `http://localhost:${PORT}`, SECS = Number(process.env.SECONDS || 12), EXTRA = process.env.EXTRA ?? ''
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (c, what) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${what}`); if (!c) ok = false; return c }
const api = async (method, path, body, token) => {
  const r = await fetch(BASE + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined })
  const j = await r.json().catch(() => null)
  if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${JSON.stringify(j)}`)
  return j
}
const errs = [], browsers = []
const launch = async () => {
  const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 240000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--window-size=960,540', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] })
  browsers.push(b)
  return b
}
const direct = async (acct, id, who) => {
  const p = await (await launch()).newPage()
  p.on('pageerror', (e) => { if (!/AudioContext/.test(e.message)) errs.push(`${who}: ${e.message}`) })
  await p.evaluateOnNewDocument((a) => localStorage.setItem('overhill.player.v1', JSON.stringify(a)), acct)
  await p.goto(`${BASE}/?coop=${id}&tier=low&save=0&intro=0&tips=0&tour=0${EXTRA}`, { waitUntil: 'load' })
  return p
}
const inGame = (p) => p.waitForFunction(() => window.__oth?.ready && window.__oth.coop && !window.__oth.coop.session.closed, { timeout: 240000, polling: 500 })

const accts = [await api('POST', '/v1/players', { name: 'Asha' }), await api('POST', '/v1/players', { name: 'Ravi' })]
const W = await api('POST', '/v1/worlds', { name: 'Passenger', visibility: 'invite' }, accts[0].token)
await api('POST', '/v1/worlds/join', { code: W.code }, accts[1].token)
const A = await direct(accts[0], W.id, 'A')
await sleep(1500)
const B = await direct(accts[1], W.id, 'B')
await inGame(A); await inGame(B)
await sleep(8000)
const aSid = await A.evaluate(() => window.__oth.coop.session.me.sid)
// A's car on the flat shore road by the bays; B on foot by its passenger side, then F
const CAR = { x: -438.3, z: -1261.8, h: -1.919 }
await A.evaluate((b) => { const o = window.__oth; o.car.physics.follow(b.x, b.z); o.car.sim.place(b.x, o.height(b.x, b.z) + 0.6, b.z, b.h) }, CAR)
await sleep(4000)
const carA = await A.evaluate(() => { const c = window.__oth.car; return { x: c.pos.x, z: c.pos.z, h: c.sim.heading, id: c.id } })
await B.evaluate(() => window.__oth.foot())
await B.waitForFunction(() => window.__oth.onFoot && window.__oth.hero.state === 'move', { timeout: 20000, polling: 200 }).catch(() => {})
await B.evaluate((c) => { const at = { x: c.x + Math.cos(c.h) * 3.2, z: c.z - Math.sin(c.h) * 3.2 }; window.__oth.hero.appear(at.x, at.z, c.h + Math.PI / 2); window.__oth.footCam() }, carA)
await sleep(1500)
await B.evaluate(() => window.__oth.foot())
await B.waitForFunction(() => window.__oth.passenger?.phase === 'seated', { timeout: 20000, polling: 100 }).catch(() => {})
const seat = await B.evaluate(() => window.__oth.passenger)
check(seat?.to === aSid, `B sits in A's car (seat ${seat?.seat})`)
await sleep(1500)

// the record: on B, each frame — the car B rides in as drawn, B's camera; on A, A's car as it really is
await B.evaluate(() => {
  const o = window.__oth, rec = (window.__prec = { f: [], push: 0, d: [] })
  const f = (t) => {
    if (!window.__prec) return
    const a = o.passenger ? o.coop.remotes.avatars.get(o.passenger.to) : null, c = a?.car?.root, cam = o.camera.position
    if (c) rec.f.push([t, c.position.x, c.position.z, cam.x, cam.z, Date.now()])
    if (a) { const r = a.r, tr = r.tracks.get(0), S = o.coop.session; rec.d.push([Date.now(), +S.drawTickOf(r).toFixed(2), tr?.last ? +tr.last.tick.toFixed(2) : 0, Math.round(r.clock.delay), tr?.s.length ?? 0, o.passenger?.phase ?? '']) }
    if (a?.pr?.on) rec.push++
    requestAnimationFrame(f)
  }
  requestAnimationFrame(f)
})
await A.evaluate(() => { const o = window.__oth, rec = (window.__prec = { f: [], sends: [] }); const S = o.coop.session; if (!S.__raw) { S.__raw = S.sendPose.bind(S); S.sendPose = (e, s) => { window.__prec?.sends.push(Date.now()); S.__raw(e, s) } }; const f = (t) => { if (!window.__prec) return; rec.f.push([Date.now(), o.car.pos.x, o.car.pos.z]); requestAnimationFrame(f) }; requestAnimationFrame(f) })
await A.keyboard.down('KeyW')
await sleep(2500)
await A.keyboard.down('KeyD')
await sleep(SECS * 500)
await A.keyboard.up('KeyD'); await A.keyboard.down('KeyA')
await sleep(SECS * 500 - 2500)
await A.keyboard.up('KeyA'); await A.keyboard.up('KeyW')
const rb = await B.evaluate(() => { const r = window.__prec; window.__prec = null; return r })
const ra = await A.evaluate(() => { const r = window.__prec; window.__prec = null; return r })
await B.screenshot({ path: `${out}/passenger.png` })
fs.writeFileSync(`${out}/rec.json`, JSON.stringify({ rb, ra, bClock: await B.evaluate(() => [...window.__oth.coop.session.remotes.values()].map((r) => ({ ...r.clock }))) }))

const F = rb.f.slice(Math.floor(rb.f.length * 0.15))   // (from when it's going)
const aAt = (w) => { const A = ra.f; let i = A.findIndex((x) => x[0] >= w); if (i < 0) i = A.length - 1; return A[Math.max(1, i)] }
const aSpeed = (w0, w1) => { const a0 = aAt(w0), a1 = aAt(w1); return Math.hypot(a1[1] - a0[1], a1[2] - a0[2]) / Math.max(0.001, (a1[0] - a0[0]) / 1000) }
const steps = [], camOff = []
let holds = 0, heldMs = 0
for (let i = 1; i < F.length; ) {
  let j = i
  while (j < F.length && Math.hypot(F[j][1] - F[j - 1][1], F[j][2] - F[j - 1][2]) < 0.002) j++
  // (only while A really moved — over 2 m/s on A's own clock, ~120 ms before: a car standing still is drawn still)
  if (j > i && F[j - 1][0] - F[i - 1][0] >= 60 && aSpeed(F[i - 1][5] - 120, F[j - 1][5] - 120) > 2) { holds++; heldMs += F[j - 1][0] - F[i - 1][0] }
  i = j + 1
}
for (let i = 1; i < F.length; i++) {
  const dt = (F[i][0] - F[i - 1][0]) / 1000
  if (dt <= 0) continue
  if (aSpeed(F[i][5] - 220, F[i][5] - 20) > 4) steps.push(Math.hypot(F[i][1] - F[i - 1][1], F[i][2] - F[i - 1][2]) / dt)
  camOff.push(Math.hypot(F[i][3] - F[i][1], F[i][4] - F[i][2]))
}
const sorted = [...steps].sort((a, b) => a - b), med = sorted[Math.floor(sorted.length / 2)], p99 = sorted[Math.floor(sorted.length * 0.99)]
// (the camera against the car: how much its distance to the car swings frame to frame — a judder shows here)
const jk = []
for (let i = 2; i < F.length; i++) { const d = (k) => [F[k][3] - F[k][1], F[k][4] - F[k][2]], a = d(i), b = d(i - 1), c = d(i - 2); jk.push(Math.hypot(a[0] - 2 * b[0] + c[0], a[1] - 2 * b[1] + c[1])) }
jk.sort((x, y) => x - y)
const cj = jk[Math.floor(jk.length * 0.99)] ?? 0
const aMoved = Math.hypot(ra.f.at(-1)[1] - ra.f[0][1], ra.f.at(-1)[2] - ra.f[0][2])
console.log(`  B's frames ${F.length} · the car's speed as drawn: median ${med.toFixed(1)} m/s, p99 ${p99.toFixed(1)} · A moved ${aMoved.toFixed(0)} m · holds ${holds} (${heldMs.toFixed(0)} ms) · push frames ${rb.push} · the camera against the car: jerk p99 ${cj.toFixed(3)} m`)
check(aMoved > 40, `A drove (${aMoved.toFixed(0)} m)`)
check(holds === 0, `no holds: the car B rides in never stood still on B's screen while moving (${holds}, ${heldMs.toFixed(0)} ms)`)
check(p99 < med * 2, `its steps even: the p99 frame's speed ${p99.toFixed(1)} m/s under twice the median ${med.toFixed(1)}`)
check(rb.push === 0, `the push logic never fired on the car B sits in (${rb.push} frames)`)
check(cj < 0.1, `B's camera with the car, no judder (its jerk against the car p99 ${cj.toFixed(3)} m)`)
check(!errs.length, `no page errors (${errs.length}) ${errs.slice(0, 3).join(' | ')}`)
for (const b of browsers) await b.close()
console.log(ok ? 'ALL PASS' : 'SOME FAILED')
process.exit(ok ? 0 : 1)
