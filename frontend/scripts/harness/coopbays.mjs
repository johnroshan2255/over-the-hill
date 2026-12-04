// coopbays.mjs [outDir] — FOUR A ROOM, EACH IN A BAY (2026-12-04 — the user: "in multiplayer limit it to 4 users in a
// room, and make sure even if 4 come at the same time we have space for all 4 — no car overlapping issues or one above
// another; like a small ground for 4 people; in solo the other places empty"):
//   1 four players load a new game into one room AT THE SAME MOMENT: four different bays (the server's `bay`), each car
//     parked on its own (start.ts bays) — on every screen the three others drawn, none overlapping ours box to box, none
//     above or under another
//   2 a fifth is refused: the room is full (4 / 4)
//   3 solo (no session): the car on bay 0, the other three empty
// Needs the server (cd backend && cargo run) and the dev server.   env: BASE (http://localhost:5200; the LAN one:
// https://localhost:5300 — NODE_TLS_REJECT_UNAUTHORIZED=0 for its certificate)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const out = process.argv[2] ?? 'coopbays'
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
const launch = async () => {
  const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', acceptInsecureCerts: true, protocolTimeout: 240000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--window-size=640,360', '--mute-audio', '--ignore-certificate-errors', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'], defaultViewport: { width: 640, height: 360 } })
  browsers.push(b)
  return b
}
const open = async (acct, id, who) => {
  const p = await (await launch()).newPage()
  p.on('pageerror', (e) => { if (/AudioContext/.test(e.message)) return; errs.push(`${who}: ${e.message}`); console.log(`[${who} pageerror]`, e.message) })
  if (acct) await p.evaluateOnNewDocument((a) => localStorage.setItem('overhill.player.v1', JSON.stringify(a)), acct)
  await p.goto(`${BASE}/?${id ? `coop=${id}&` : ''}tier=low&save=0`, { waitUntil: 'load' })
  await p.waitForFunction((co) => window.__oth?.ready && (!co || (window.__oth.coop && !window.__oth.coop.session.closed)), { timeout: 300000, polling: 500 }, !!id)
  return p
}
/** on page p: our bay, where we are, and the others drawn — how far ours is from each, box to box (< 0: overlapping) */
const look = (p) => p.evaluate(() => {
  const o = window.__oth, h = o.car.half, me = { x: o.car.pos.x, z: o.car.pos.z, r: Math.hypot(h.x, h.z), h: o.car.sim.heading, hx: h.x, hz: h.z }
  const others = o.coop ? o.coop.remotes.occupied().filter((q) => q.hx !== undefined) : []
  return { bay: o.coop?.session.bay ?? null, x: me.x, y: o.car.pos.y, z: me.z, others: others.map((q) => ({ x: q.x, z: q.z })), gaps: others.map((q) => o.footGap(me, q)) }
})

const names = ['Asha', 'Ravi', 'Meera', 'Arjun']
const accts = []
for (const n of names) accts.push((await api('POST', '/v1/players', { name: n })).j)
const W = (await api('POST', '/v1/worlds', { name: 'Bays test', visibility: 'invite' }, accts[0].token)).j
for (const a of accts.slice(1)) await api('POST', '/v1/worlds/join', { code: W.code }, a.token)

console.log('\n— 1 · four at the same moment —')
const pages = await Promise.all(accts.map((a, i) => open(a, W.id, names[i])))
await sleep(8000)   // (everyone's poses through: the others drawn)
const L = []
for (let i = 0; i < 4; i++) { L.push(await look(pages[i])); await pages[i].screenshot({ path: `${out}/1_${names[i]}.png` }) }
const BAYS = await pages[0].evaluate(async () => (await import('/src/oth/start.ts')).START_SPOTS.valley.bays)
console.log('  ', JSON.stringify(L.map((l) => ({ bay: l.bay, x: +l.x.toFixed(1), z: +l.z.toFixed(1), y: +l.y.toFixed(2), gaps: l.gaps.map((g) => +g.toFixed(2)) }))))
check(new Set(L.map((l) => l.bay)).size === 4 && L.every((l) => l.bay >= 0 && l.bay < 4), `four different bays: ${L.map((l) => l.bay).join(', ')}`)
check(L.every((l) => Math.hypot(l.x - BAYS[l.bay].x, l.z - BAYS[l.bay].z) < 1.5), 'each car parked on its own bay')
check(L.every((l) => l.others.length === 3), `on every screen the three others drawn (${L.map((l) => l.others.length).join(', ')})`)
check(L.every((l) => l.gaps.every((g) => g > 0.8)), `no two cars overlapping, box to box (the least gap ${Math.min(...L.flatMap((l) => l.gaps)).toFixed(2)} m)`)
const ys = L.map((l) => l.y)
check(Math.max(...ys) - Math.min(...ys) < 0.6, `none above another: all on the level pad (heights ${ys.map((y) => y.toFixed(2)).join(', ')})`)

console.log('\n— 2 · a fifth —')
const fifth = (await api('POST', '/v1/players', { name: 'Kiran' })).j
const j5 = await api('POST', '/v1/worlds/join', { code: W.code }, fifth.token)
check(j5.s === 409 && /full/.test(JSON.stringify(j5.j)), `the fifth refused: ${j5.s} ${JSON.stringify(j5.j)}`)
for (const b of browsers.splice(0)) await b.close()

console.log('\n— 3 · solo —')
const solo = await open(null, null, 'solo')
await sleep(3000)
const s = await look(solo)
check(Math.hypot(s.x - BAYS[0].x, s.z - BAYS[0].z) < 1.5, `solo: the car on bay 0 (${s.x.toFixed(1)}, ${s.z.toFixed(1)})`)
await solo.screenshot({ path: `${out}/3_solo.png` })
for (const b of browsers) await b.close()

check(errs.length === 0, `no page errors (${errs.length})`)
console.log(ok ? 'ALL PASS' : 'SOME FAILED')
process.exit(ok ? 0 : 1)
