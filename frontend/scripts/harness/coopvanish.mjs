// coopvanish.mjs [outDir] — IS ANOTHER PLAYER EVER DRAWN NOWHERE? (2026-12-12 — the user: "sometimes A disappears" —
// docs/PLAN_fuel_chute.md §2). Two players by the lake's bays; Ravi on foot, his camera on Asha wherever she goes.
// Asha, for MINUTES (env), round after round: drives off (a curve, 6 s), stops, gets out, walks a few steps, back to
// her door and in (F: the walk, the clip), and every third round her car changed (a model Ravi's screen may not have).
// Every frame on Ravi's screen: is she on his screen (in the frustum, within 120 m, the ground not over her), and is
// she DRAWN there — her walker, or her car with her sat in it? Each run of frames she isn't is listed with why (her
// pose's kind, her walker's state, her car's model, its `on`).
// Needs the server (cd backend && cargo run --release) and the dev server.   env: PORT (5200), MINUTES (3)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const dir = process.argv[2] || 'vg/coopvanish'
fs.mkdirSync(dir, { recursive: true })
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const BASE = `http://localhost:${process.env.PORT || 5200}`
const MIN = +(process.env.MINUTES || 3)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (c, w) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${w}`); if (!c) ok = false; return c }
const api = async (method, path, body, token) => { const r = await fetch(BASE + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined }); const j = await r.json().catch(() => null); if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${JSON.stringify(j)}`); return j }
const browsers = [], errs = []
const direct = async (acct, id, who) => {
  const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 240000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--window-size=960,540', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], defaultViewport: { width: 960, height: 540 } })
  browsers.push(b)
  const p = await b.newPage()
  p.on('pageerror', (e) => { if (!/AudioContext/.test(e.message)) errs.push(`[${who}] ${e.message}`) })
  await p.evaluateOnNewDocument((a) => localStorage.setItem('overhill.player.v1', JSON.stringify(a)), acct)
  await p.goto(`${BASE}/?coop=${id}&tier=low&save=0&hour=14&sound=0&tips=0&tour=0&solorace=0`, { waitUntil: 'load' })
  await p.waitForFunction(() => window.__oth?.ready && window.__oth.coop && !window.__oth.coop.session.closed, { timeout: 240000, polling: 500 })
  await sleep(2500)
  return p
}
const asha = await api('POST', '/v1/players', { name: 'Asha' }), ravi = await api('POST', '/v1/players', { name: 'Ravi' })
const W = await api('POST', '/v1/worlds', { name: 'Vanish test', visibility: 'invite' }, asha.token)
await api('POST', '/v1/worlds/join', { code: W.code }, ravi.token)
const A = await direct(asha, W.id, 'Asha'), R = await direct(ravi, W.id, 'Ravi')
const sidA = await A.evaluate(() => window.__oth.coop.session.me.sid)
const CAR = { x: -438.3, z: -1261.8, h: -1.919 }, F = [-Math.sin(CAR.h), -Math.cos(CAR.h)], RR = [-F[1], F[0]]
const HOME = { x: CAR.x + F[0] * 40 + RR[0] * 8, z: CAR.z + F[1] * 40 + RR[1] * 8, h: CAR.h + Math.PI / 2 }
for (const [P, k] of [[A, 40], [R, 80]]) {
  const b = { x: CAR.x + F[0] * k + RR[0] * 8, z: CAR.z + F[1] * k + RR[1] * 8, h: CAR.h + Math.PI / 2 }
  await P.evaluate((b) => { const o = window.__oth; o.car.physics.follow(b.x, b.z); o.car.sim.place(b.x, o.height(b.x, b.z) + 0.6, b.z, b.h) }, b)
}
await sleep(6000)
await R.evaluate(() => window.__oth.foot()); await R.waitForFunction(() => window.__oth.onFoot, { timeout: 20000 })
await sleep(3500) // (his own clip out played: it sets him down by his door at its end)
// Ravi stands 25 m off her start; his camera follows her (his eyes, on her) — sampled every frame
await R.evaluate((a) => {
  const o = window.__oth, x = a.home.x + a.rr[0] * 25, z = a.home.z + a.rr[1] * 25
  o.drive(true)
  window.__vanish = { runs: [], cur: null, frames: 0, onScreen: 0 }
  const V = window.__vanish
  const f = () => {
    const av = o.coop.remotes.avatars.get(a.sid), cam = o.camera
    if (av && av.shown) {
      const p = av.pos
      const d = Math.hypot(p.x - o.hero.pos.x, p.z - o.hero.pos.z)
      // (what the game decides to draw of her — before the frustum and the hills cull it, as everything is)
      const on = d < 150
      if (on) {
        V.onScreen++
        const h = av.hero, c = av.car
        const carDrawn = !!c.root.userData.on && !!c.model
        const heroDrawn = !!h && h.state !== 'hidden' && (!h.seated || carDrawn)
        const inCar = av.kind === 1 || av.kind === 2
        const drawn = inCar ? carDrawn && heroDrawn : heroDrawn
        if (!drawn) {
          const why = `kind ${av.kind} hero ${h ? `${h.state}${h.seated ? ' seated' : ''} root ${h.root.visible}` : 'none'} car ${c.id}${c.model ? '' : ' (no model)'} on ${!!c.root.userData.on} root ${c.root.visible} move ${!!av.move} d ${d.toFixed(0)}`
          if (!V.cur || V.cur.why !== why) { V.cur = { why, n: 0, t: performance.now() }; V.runs.push(V.cur) }
          V.cur.n++
        } else V.cur = null
      }
      V.frames++
    }
    requestAnimationFrame(f)
  }
  requestAnimationFrame(f)
}, { home: HOME, rr: RR, sid: sidA })
const cars = ['scoutling', 'sierra', 'offroader', 'e30']
const t0 = Date.now()
let round = 0
const key = async (k, ms) => { await A.keyboard.down(k); await sleep(ms); await A.keyboard.up(k) }
while (Date.now() - t0 < MIN * 60000) {
  round++
  // (back home if she strayed: kept on Ravi's screen)
  await A.evaluate((h) => { const o = window.__oth, c = o.car.pos; if (Math.hypot(c.x - h.x, c.z - h.z) > 50) { o.car.physics.follow(h.x, h.z); o.car.sim.place(h.x, o.height(h.x, h.z) + 0.6, h.z, h.h) } }, HOME)
  // drive a curve
  await A.keyboard.down('KeyW'); await key(round % 2 ? 'KeyA' : 'KeyD', 2500); await sleep(1500); await A.keyboard.up('KeyW')
  await key('Space', 2500)
  // out, a few steps, back to the door and in
  await A.evaluate(() => window.__oth.foot()); await sleep(3200)
  await key('KeyW', 900); await sleep(300)
  await A.evaluate(() => { const o = window.__oth, d = o.car.driverDoor, r = o.car.root; if (!d) return; const p = r.localToWorld(d.hinge.clone().add({ x: -0.9, y: 0, z: d.length * 0.5 })); o.hero.appear(p.x, p.z, o.hero.heading) })
  await sleep(500)
  await A.evaluate(() => window.__oth.foot()); await sleep(4500)
  if (round % 3 === 0) { const id = cars[(round / 3 - 1) % cars.length]; await A.evaluate(async (id) => { await window.__oth.car.setCar(id) }, id); await sleep(2500) }
}
const V = await R.evaluate(() => ({ dbg: window.__vanish.dbg, runs: window.__vanish.runs, frames: window.__vanish.frames, onScreen: window.__vanish.onScreen }))
const bad = V.runs.reduce((s, r) => s + r.n, 0)
console.log(`${round} rounds in ${MIN} min; ${V.onScreen} of ${V.frames} frames she was on Ravi's screen; undrawn there ${bad} frames in ${V.runs.length} runs`)
const why = new Map(); for (const r of V.runs) why.set(r.why.replace(/ d \d+$/, ''), (why.get(r.why.replace(/ d \d+$/, '')) ?? 0) + r.n)
for (const [w, n] of [...why].sort((a, b) => b[1] - a[1]).slice(0, 12)) console.log(`   ${n} frames — ${w}`)
check(V.onScreen > 1000, `she was watched (${V.onScreen} frames on screen)`)
check(bad === 0, `never drawn nowhere on his screen (${bad} frames)`)
check(errs.length === 0, errs.length ? `errors: ${errs.slice(0, 3).join(' | ')}` : 'no page errors')
await R.screenshot({ path: `${dir}/end.png` })
for (const b of browsers) await b.close()
console.log(ok ? 'ALL PASS' : 'SOME FAILED')
process.exit(ok ? 0 : 1)
