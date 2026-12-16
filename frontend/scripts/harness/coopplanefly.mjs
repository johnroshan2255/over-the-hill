// coopplanefly.mjs [outDir] — THE SECOND PLAYER FLIES TOO (2026-12-16, docs/BUGS_1215.md §2 — the user: "multiplayer guy
// cant fly plane … not even showing f"): Asha and Ravi in one session; each walks to their own Kestrel on Stillwater
// Field (its bay by their number — Plane.park) — the screen offers FLY THE KESTREL by its door, F: flying.
// Needs the server and the dev server.   env: PORT (5200)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const out = process.argv[2] ?? 'coopgarage'
fs.mkdirSync(out, { recursive: true })
const PORT = process.env.PORT || 5200, BASE = `http://localhost:${PORT}`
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
  const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 240000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--window-size=960,540', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], defaultViewport: { width: 960, height: 540 } })
  browsers.push(b)
  return b
}
const direct = async (acct, id, who) => {
  const p = await (await launch()).newPage()
  p.on('pageerror', (e) => { if (/AudioContext/.test(e.message)) return; errs.push(`${who}: ${e.message}`); console.log(`[${who} pageerror]`, e.message) })
  await p.evaluateOnNewDocument((a) => localStorage.setItem('overhill.player.v1', JSON.stringify(a)), acct)
  await p.goto(`${BASE}/?coop=${id}&tier=low&save=0&hour=14`, { waitUntil: 'load' })
  await p.waitForFunction(() => window.__oth?.ready && window.__oth.coop && !window.__oth.coop.session.closed, { timeout: 240000, polling: 500 })
  await sleep(2500)
  await p.evaluate(() => { window.__oth.journal.coins = 5000 })
  return p
}

const asha = await api('POST', '/v1/players', { name: 'Asha' }), ravi = await api('POST', '/v1/players', { name: 'Ravi' })
const W = await api('POST', '/v1/worlds', { name: 'Plane test', visibility: 'invite' }, asha.token)
await api('POST', '/v1/worlds/join', { code: W.code }, ravi.token)
const A = await direct(asha, W.id, 'Asha'), R = await direct(ravi, W.id, 'Ravi')
for (const [P, who] of [[R, 'Ravi'], [A, 'Asha']]) {
  console.log(`\n— ${who} to their Kestrel —`)
  await P.bringToFront()
  await P.waitForFunction(() => window.__oth.plane?.ready, { timeout: 120000, polling: 500 }).catch(() => {})
  await P.evaluate(() => window.__oth.foot())
  await P.waitForFunction(() => window.__oth.onFoot && window.__oth.hero.state === 'move', { timeout: 20000, polling: 200 }).catch(() => {})
  const st = await P.evaluate(() => { const o = window.__oth, pl = o.plane, d = pl.doorOutside(); return { sid: o.coop.session.me.sid, bay: pl.bay, ready: pl.ready, pos: [pl.sim.p.x, pl.sim.p.z].map(Math.round), door: [d.x, d.y, d.z] } })
  console.log('  ', JSON.stringify(st))
  // (by its door, 1.5 m out, facing it)
  await P.evaluate((d) => { const o = window.__oth; o.hero.appear(d[0] + 1.2, d[2] + 0.6, 0, undefined, d[1] + 1.5); o.footCam() }, st.door)
  await sleep(6000)
  const at = await P.evaluate(() => { const o = window.__oth, d = o.plane.doorOutside(); return { act: o.actionNow, can: o.plane.canBoard(o.hero.pos), hero: [o.hero.pos.x, o.hero.pos.y, o.hero.pos.z].map((v) => +v.toFixed(1)), door: [d.x, d.y, d.z].map((v) => +v.toFixed(1)), speed: o.plane.sim.speed, wrecked: o.plane.sim.wrecked } })
  check(at.act === 'Fly the Kestrel', `${who}: FLY THE KESTREL offered by its door`, JSON.stringify(at))
  await P.keyboard.press('KeyF')
  await sleep(4000)
  check(await P.evaluate(() => window.__oth.flying ?? window.__oth.plane.flying), `${who}: F — in it`)
  await P.screenshot({ path: `${out}/${who}_plane.png` })
}
console.log(errs.length ? `errors: ${errs.join(' | ')}` : 'no page errors')
for (const b of browsers) await b.close().catch(() => {})
console.log(ok ? '\nALL PASS' : '\nSOME FAILED')
process.exit(ok ? 0 : 1)
