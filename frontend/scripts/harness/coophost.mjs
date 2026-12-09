// coophost.mjs [outDir] — CO-OP: A NEWCOMER SET DOWN BY THE HOST (2026-12-09 — the user: "in multiplayer he will spawn
// near the host in public or in private"; main.ts byHost — it was the start's four bays by the lake):
//   1 PRIVATE (invite-only): the host comes alone and drives off — put 300 m from the start, by the shack —; then three
//     join AT THE SAME MOMENT: each one's car within 30 m of the host's, facing about the host's way, none overlapping
//     another box to box (each tried its own place first — the server's `bay`), every car standing on the ground
//   2 PUBLIC (find a public session): the room's host as the server says; a newcomer set down by them
//   3 SOLO: a new game on the ridge's knoll (start.ts spawn), 06:33, the camera held off the car's side
// Needs the server (cd backend && cargo run) and the dev server.   env: BASE (http://localhost:5200)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const out = process.argv[2] ?? 'coophost'
fs.mkdirSync(out, { recursive: true })
const BASE = process.env.BASE ?? `http://localhost:${process.env.PORT || 5200}`
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (c, what) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${what}`); if (!c) ok = false; return c }
const api = async (method, path, body, token) => {
  const r = await fetch(BASE + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined })
  const j = await r.json().catch(() => null)
  return { s: r.status, j }
}
const errs = [], browsers = []
const launch = async (w = 640, h = 360) => {
  const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', acceptInsecureCerts: true, protocolTimeout: 240000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', `--window-size=${w},${h}`, '--mute-audio', '--ignore-certificate-errors', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'], defaultViewport: { width: w, height: h } })
  browsers.push(b)
  return b
}
const open = async (acct, id, who, size) => {
  const p = await (await launch(...(size ?? []))).newPage()
  p.on('pageerror', (e) => { if (/AudioContext/.test(e.message)) return; errs.push(`${who}: ${e.message}`); console.log(`[${who} pageerror]`, e.message) })
  if (acct) await p.evaluateOnNewDocument((a) => localStorage.setItem('overhill.player.v1', JSON.stringify(a)), acct)
  await p.goto(`${BASE}/?${id ? `coop=${id}&` : ''}tier=low&save=0&tour=0&tips=0&solorace=0`, { waitUntil: 'load' })
  await p.waitForFunction((co) => window.__oth?.ready && window.__oth.car?.sim && (!co || (window.__oth.coop && !window.__oth.coop.session.closed)), { timeout: 300000, polling: 500 }, !!id)
  return p
}
/** on page p: who hosts, our bay, where our car is, its heading and how far it stands off the ground; the others' gaps */
const look = (p) => p.evaluate(() => {
  const o = window.__oth, h = o.car.half, me = { x: o.car.pos.x, z: o.car.pos.z, r: Math.hypot(h.x, h.z), h: o.car.sim.heading, hx: h.x, hz: h.z }
  const others = o.coop ? o.coop.remotes.occupied().filter((q) => q.hx !== undefined) : []
  return { sid: o.coop?.session.me.sid ?? 0, host: o.coop?.session.host ?? 0, bay: o.coop?.session.bay ?? null, x: me.x, z: me.z, y: o.car.pos.y, ground: o.height(me.x, me.z), h: me.h, others: others.length, gaps: others.map((q) => o.footGap(me, q)) }
})
const angle = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)))
const SHACK = { x: -330, z: -1200, h: -1.9 }

// ================================================================ 1 private
console.log('\n— 1 · private: three join a host who drove off —')
const names = ['Host', 'Ravi', 'Meera', 'Arjun']
const accts = []
for (const n of names) accts.push((await api('POST', '/v1/players', { name: n })).j)
const W = (await api('POST', '/v1/worlds', { name: 'Host test', visibility: 'invite' }, accts[0].token)).j
for (const a of accts.slice(1)) await api('POST', '/v1/worlds/join', { code: W.code }, a.token)
const host = await open(accts[0], W.id, 'Host')
await host.waitForFunction(() => window.__oth.coop.session.host !== 0, { timeout: 30000, polling: 200 })
check(await host.evaluate(() => window.__oth.coop.session.isHost), 'the first in hosts')
await host.evaluate((s) => window.__oth.car.placeAt(s.x, s.z, s.h), SHACK)
await sleep(3000)
const H = await look(host)
console.log(`   the host at (${H.x.toFixed(0)}, ${H.z.toFixed(0)})`)
const joiners = await Promise.all(accts.slice(1).map((a, i) => open(a, W.id, names[i + 1])))
await sleep(12000)
const L = [await look(host)]
for (let i = 0; i < 3; i++) { L.push(await look(joiners[i])); await joiners[i].screenshot({ path: `${out}/1_${names[i + 1]}.png` }) }
await host.screenshot({ path: `${out}/1_Host.png` })
for (const l of L.slice(1)) console.log(`   bay ${l.bay}: (${l.x.toFixed(1)}, ${l.z.toFixed(1)}) — ${Math.hypot(l.x - H.x, l.z - H.z).toFixed(1)} m from the host, ${(angle(l.h, H.h) * 180 / Math.PI).toFixed(0)}° off its heading, ${(l.y - l.ground).toFixed(2)} m over the ground`)
check(L.slice(1).every((l) => l.host === L[0].sid), 'every joiner knows who hosts')
check(L.slice(1).every((l) => Math.hypot(l.x - H.x, l.z - H.z) < 30), 'each joiner set down within 30 m of the host')
check(L.slice(1).every((l) => angle(l.h, H.h) < 0.35), "each facing about the host's way")
check(L.every((l) => l.others === 3), `on every screen the three others drawn (${L.map((l) => l.others).join(', ')})`)
check(L.every((l) => l.gaps.every((g) => g > 0.8)), `no two cars overlapping, box to box (the least gap ${Math.min(...L.flatMap((l) => l.gaps)).toFixed(2)} m)`)
check(L.every((l) => l.y - l.ground > -0.5 && l.y - l.ground < 2), `every car on the ground (${L.map((l) => (l.y - l.ground).toFixed(2)).join(', ')} m over it)`)
for (const b of browsers.splice(0)) await b.close()

// ================================================================ 2 public
console.log('\n— 2 · public —')
const pa = (await api('POST', '/v1/players', { name: 'Pub1' })).j, pb = (await api('POST', '/v1/players', { name: 'Pub2' })).j
const PW = (await api('POST', '/v1/sessions/public', {}, pa.token)).j
const pubId = PW.id ?? PW.world?.id
const p1 = await open(pa, pubId, 'Pub1')
await p1.waitForFunction(() => window.__oth.coop.session.host !== 0, { timeout: 30000, polling: 200 })
const hostSid = await p1.evaluate(() => window.__oth.coop.session.host)
const meSid = await p1.evaluate(() => window.__oth.coop.session.me.sid)
if (hostSid === meSid) await p1.evaluate((s) => window.__oth.car.placeAt(s.x + 40, s.z + 30, s.h), SHACK)
await sleep(3000)
const P1 = await look(p1)
await api('POST', '/v1/sessions/public', {}, pb.token)
const p2 = await open(pb, pubId, 'Pub2')
await sleep(10000)
const P2 = await look(p2)
const hostAt = await p2.evaluate((sid) => window.__oth.coop.remotes.whereIs(sid), P2.host)
console.log(`   the host sid ${P2.host} (Pub1 ${meSid}) at ${hostAt ? `(${hostAt.x.toFixed(0)}, ${hostAt.z.toFixed(0)})` : '—'}; Pub2 at (${P2.x.toFixed(0)}, ${P2.z.toFixed(0)})`)
check(!!hostAt && Math.hypot(P2.x - hostAt.x, P2.z - hostAt.z) < 30, 'the newcomer set down within 30 m of the public room\'s host')
check(P2.gaps.every((g) => g > 0.8), 'clear of every car')
await p2.screenshot({ path: `${out}/2_public.png` })
void P1
for (const b of browsers.splice(0)) await b.close()

// ================================================================ 3 solo
console.log('\n— 3 · solo: a new game on the knoll —')
const solo = await open(null, null, 'solo', [1522, 717])
await sleep(6000)
const s = await solo.evaluate(() => { const o = window.__oth; return { x: o.car.pos.x, z: o.car.pos.z, hour: o.hour } })
check(Math.hypot(s.x + 1084, s.z + 1476) < 3, `the car on the knoll (${s.x.toFixed(1)}, ${s.z.toFixed(1)})`)
check(Math.abs(s.hour - 6.55) < 0.2, `at 06:33 (${s.hour.toFixed(2)})`)
await solo.screenshot({ path: `${out}/3_solo.png` })
for (const b of browsers) await b.close()

check(errs.length === 0, `no page errors (${errs.length})`)
console.log(ok ? 'ALL PASS' : 'SOME FAILED')
process.exit(ok ? 0 : 1)
