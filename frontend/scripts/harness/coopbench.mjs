// coopbench.mjs — SAT ON A BENCH IN CO-OP (Benches.ts, Remotes.sitStep — 2026-12-14): B on foot sits on a camp's log
// (E); on A's screen B's walker sits down and rests there; B stands (W) — A sees him get up and walk again. Then A sits
// on the same log: B's seat is not offered to A while B sits on it (a long log: the other place is).
//   env: PORT (5201), TIER (low)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
fs.mkdirSync('benchshots', { recursive: true })
const PORT = process.env.PORT || 5201, BASE = `http://localhost:${PORT}`
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (c, what) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${what}`); if (!c) ok = false }
const api = async (method, path, body, token) => { const r = await fetch(BASE + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined }); const j = await r.json().catch(() => null); if (!r.ok) throw new Error(`${method} ${path}: ${r.status}`); return j }
const accts = [await api('POST', '/v1/players', { name: 'Asha' }), await api('POST', '/v1/players', { name: 'Ravi' })]
const world = await api('POST', '/v1/worlds', { name: 'Bench', map: 'valley' }, accts[0].token)
await api('POST', '/v1/worlds/join', { code: world.code }, accts[1].token)
const browsers = []
const open = async (who) => {
  const b = await puppeteer.launch({ executablePath: process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'), headless: 'new', protocolTimeout: 600000, args: [`--use-angle=${process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'}`, '--ignore-gpu-blocklist', '--window-size=1000,600', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], defaultViewport: { width: 1000, height: 600 } })
  browsers.push(b)
  const p = await b.newPage()
  p.on('pageerror', (e) => console.log(`[${who.name}]`, e.message))
  await p.evaluateOnNewDocument((a) => localStorage.setItem('overhill.player.v1', JSON.stringify(a)), { id: who.id, name: who.name, token: who.token })
  await p.goto(`${BASE}/?coop=${world.id}&tier=${process.env.TIER || 'low'}&hour=12&time=0&save=0&dpr=fixed&weaponsites=0&weather=clear&sound=0&tour=0&tips=0&companion=off&solorace=0&intro=0`, { waitUntil: 'load', timeout: 180000 })
  await p.waitForFunction(() => window.__oth?.ready && window.__oth.coop, { timeout: 240000, polling: 250 })
  return p
}
const A = await open(accts[0]), B = await open(accts[1])
await sleep(4000)
const sB = await B.evaluate(() => window.__oth.coop.session.me.sid)
for (const p of [A, B]) { await p.evaluate(() => window.__oth.foot()); await p.waitForFunction(() => window.__oth.onFoot && window.__oth.hero.state === 'move', { timeout: 30000 }) }
// a camp's long log: B 0.9 m before it, A 5 m off to watch
const seat = await A.evaluate(() => { const o = window.__oth, L = o.world.landmarks.list, S = o.world.landmarks.seats; return S.find((s) => s.half >= 0.75 && L.some((l) => l.kind === 'camp' && Math.hypot(l.x - s.x, l.z - s.z) < 14)) })
const put = (p, d, side) => p.evaluate((s, d, side) => { const o = window.__oth, fx = Math.sin(s.h), fz = Math.cos(s.h); const x = s.x + fx * d + fz * side, z = s.z + fz * d - fx * side; o.physics?.follow?.(x, z); o.hero.appear(x, z, s.h); o.footCam?.() }, seat, d, side)
await put(B, 0.9, 0.4)   // (0.9 m before it: the camp's chairs by the fire are seats too since 2026-12-14 — at 1.4 m one of them was nearer)
await put(A, 5, 2)
await sleep(7000)
await B.bringToFront()
check(await B.evaluate(() => window.__oth.benches.state.at), 'B: the SIT button is up by the log')
await B.keyboard.press('KeyE')
await sleep(3500)
check(await B.evaluate(() => window.__oth.benches.state.phase === 'rest'), 'B: sat and resting')
const wA = await A.evaluate((sB) => window.__oth.coop.remotes.walkerOf(sB), sB)
check(wA?.sitOn && wA.playing === 'sit_rest', `A sees B sat on the log, resting (${wA?.playing}, sitOn ${wA?.sitOn})`)
const dSeat = wA ? Math.hypot(wA.x - (seat.x + Math.sin(seat.h) * 0.22), wA.z - (seat.z + Math.cos(seat.h) * 0.22)) : 99
check(dSeat < 0.7, `… at the log (${dSeat.toFixed(2)} m from its place)`)
await A.bringToFront()
await A.screenshot({ path: 'benchshots/coop-A-sees-B.png' })
// A by the same log: B's place not offered — the other end is
await put(A, 0.9, -0.4)
await sleep(1500)
const atA = await A.evaluate(() => { const o = window.__oth; return o.benches.state.at })
check(atA, 'A: the other place on the log is offered')
await A.keyboard.press('KeyE')
await sleep(3500)
const meA = await A.evaluate(() => [window.__oth.hero.pos.x, window.__oth.hero.pos.z])
const bAt = await B.evaluate(() => [window.__oth.hero.pos.x, window.__oth.hero.pos.z])
check(Math.hypot(meA[0] - bAt[0], meA[1] - bAt[1]) > 0.6, `A and B sit side by side, not in one place (${Math.hypot(meA[0] - bAt[0], meA[1] - bAt[1]).toFixed(2)} m apart)`)
await B.screenshot({ path: 'benchshots/coop-B-sees-A.png' })
// B stands up — and walks straight off: on A's screen he is up by then, and where he walks (2026-12-14: sat was said
// in the pose through the stand too — A saw him rise 1.7 s late, held at the seat, then jump to where he had walked)
await B.bringToFront()
await B.keyboard.press('KeyE')
await B.waitForFunction(() => window.__oth.benches.state.phase === null, { timeout: 8000 }).catch(() => {})
const wA1 = await A.evaluate((sB) => window.__oth.coop.remotes.walkerOf(sB), sB)
check(wA1 && !wA1.sitOn && wA1.playing !== 'sit_rest', `B free again: A sees him up already (${wA1?.playing}, sitOn ${wA1?.sitOn})`)
await B.evaluate(() => window.__oth.footCam?.())
await B.keyboard.down('KeyW'); await sleep(1300); await B.keyboard.up('KeyW')
await sleep(350)
const bNow = await B.evaluate(() => [window.__oth.hero.pos.x, window.__oth.hero.pos.z])
const wA2 = await A.evaluate((sB) => window.__oth.coop.remotes.walkerOf(sB), sB)
const walked = Math.hypot(bNow[0] - bAt[0], bNow[1] - bAt[1]), lag = wA2 ? Math.hypot(wA2.x - bNow[0], wA2.z - bNow[1]) : 99
check(walked > 1.5, `B walks off (${walked.toFixed(1)} m)`)
check(lag < 1.2, `A sees B where he walked, not held at the seat (${lag.toFixed(2)} m from him)`)
await sleep(2000)
const wA3 = await A.evaluate((sB) => window.__oth.coop.remotes.walkerOf(sB), sB)
check(wA3 && !wA3.sitOn && wA3.playing !== 'sit_rest' && wA3.playing !== 'sit_up', `A sees B stood up and walking (${wA3?.playing}, sitOn ${wA3?.sitOn})`)
console.log(ok ? '\nALL PASS' : '\nSOME FAILED')
for (const b of browsers) await b.close()
process.exit(ok ? 0 : 1)
