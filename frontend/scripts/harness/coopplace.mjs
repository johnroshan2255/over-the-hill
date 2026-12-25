// coopplace.mjs [outDir] — WHERE YOU WERE IN A CO-OP WORLD, KEPT (2026-12-15 — the user, after a reload in a session:
// "i am now at starting place, i should be at the plane … even in coop u should keep my position saved"):
//   1 Asha alone in her world: set down far from the start (by the daily crate's island), a few seconds there; the page
//     RELOADED (as the user did) — back in the session, she's there again (within the free place's reach), not at the start
//   2 Ravi joins that world for the first time: set down by the host as before (no place of his kept)
//   3 Ravi drives off and reloads: by the host again (2026-12-25, the user: "in co-op you must spawn near the host")
//   4 Asha hosts a NEW session (2026-12-25 — "in co-op why do I always come back to the beginning"): there again, where she
//     last was — not at the start; Ravi, new to it, by her as before
// Needs the server (coopsuite.sh starts one on :5280) and the dev server.   env: BASE (http://localhost:5200)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const out = process.argv[2] ?? 'coopplace'
fs.mkdirSync(out, { recursive: true })
const BASE = process.env.BASE ?? `http://localhost:${process.env.PORT || 5200}`
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const CRATE = JSON.parse(fs.readFileSync(new URL('../../../proto/crate.json', import.meta.url), 'utf8'))
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (c, what) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${what}`); if (!c) ok = false; return c }
const api = async (method, path, body, token) => {
  const r = await fetch(BASE + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined })
  return { s: r.status, j: await r.json().catch(() => null) }
}
const errs = [], browsers = []
const page = async (acct, who) => {
  const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 240000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--window-size=640,360', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], defaultViewport: { width: 640, height: 360 } })
  browsers.push(b)
  const p = await b.newPage()
  p.on('pageerror', (e) => { if (/AudioContext/.test(e.message)) return; errs.push(`${who}: ${e.message}`); console.log(`[${who} pageerror]`, e.message) })
  // (the account set once — a reload keeps what the page saved since)
  await p.evaluateOnNewDocument((a) => { if (!localStorage.getItem('overhill.player.v1')) localStorage.setItem('overhill.player.v1', JSON.stringify(a)) }, acct)
  return p
}
const ready = (p) => p.waitForFunction(() => window.__oth?.ready && window.__oth.car.sim && window.__oth.coop && !window.__oth.coop.session.closed, { timeout: 300000, polling: 500 })
const into = async (p, id) => {
  await p.goto(`${BASE}/?coop=${id}&tier=low&tips=0&tour=0&sound=0`, { waitUntil: 'load' })
  await ready(p)
  await sleep(4000)
}
const again = async (p) => { await p.reload({ waitUntil: 'load' }); await ready(p); await sleep(5000) }
const at = (p) => p.evaluate(() => { const c = window.__oth.car.pos; return { x: +c.x.toFixed(1), z: +c.z.toFixed(1) } })
const d = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)

const [A, B] = await Promise.all(['Asha', 'Ravi'].map(async (name) => (await api('POST', '/v1/players', { name })).j))
const W = (await api('POST', '/v1/worlds', { name: 'Place test', visibility: 'invite' }, A.token)).j
await api('POST', '/v1/worlds/join', { code: W.code }, B.token)

console.log('\n— 1 · Asha alone, a reload —')
const pa = await page(A, 'Asha')
await into(pa, W.id)
const start = await at(pa)
await pa.evaluate((K) => { const o = window.__oth; o.drive(true); o.car.sim.place(K.x + 8, o.height(K.x + 8, K.z) + 0.7, K.z + 6, 1) }, CRATE)
await sleep(5000)
const there = await at(pa)
check(d(there, start) > 100, `set down far from the start (${JSON.stringify(start)} → ${JSON.stringify(there)})`)
await again(pa)
const back = await at(pa)
check(d(back, there) < 25, `after the reload she's back there (${JSON.stringify(back)}, ${d(back, there).toFixed(1)} m off), not at the start (${d(back, start).toFixed(0)} m from it)`)

console.log('\n— 2 · Ravi joins for the first time —')
const pb = await page(B, 'Ravi')
await into(pb, W.id)
await sleep(3000)
const rb = await at(pb), ha = await at(pa)
check(d(rb, ha) < 60, `set down by the host as before (${d(rb, ha).toFixed(1)} m from Asha)`)

console.log('\n— 3 · Ravi drives off and reloads —')
// (to the start, far from the host — a host's set-down would put him back by her)
await pb.evaluate((S) => { const o = window.__oth; o.car.sim.place(S.x + 6, o.height(S.x + 6, S.z) + 0.7, S.z, 2) }, start)
await sleep(5000)
const rThere = await at(pb)
await again(pb)
const rBack = await at(pb), rh = d(rBack, await at(pa))
check(rh < 60 && rh > 3, `by the host again, wherever he had left it (${rh.toFixed(1)} m from Asha, ${d(rBack, rThere).toFixed(0)} m from where he was)`)
console.log('\n— 4 · Asha hosts a new session —')
const last = await at(pa), W2 = (await api('POST', '/v1/worlds', { name: 'Place test 2', visibility: 'invite' }, A.token)).j
await api('POST', '/v1/worlds/join', { code: W2.code }, B.token)
await into(pa, W2.id); await sleep(2000)
const fresh = await at(pa)
check(d(fresh, last) < 25 && d(fresh, start) > 100, `in her new session where she last was (${d(fresh, last).toFixed(1)} m off, ${d(fresh, start).toFixed(0)} m from the start)`)
await into(pb, W2.id); await sleep(3000)
check(d(await at(pb), await at(pa)) < 60, `Ravi, new to it, by her (${d(await at(pb), await at(pa)).toFixed(1)} m)`)
await pa.screenshot({ path: `${out}/asha.png` }); await pb.screenshot({ path: `${out}/ravi.png` })
await Promise.all(browsers.map((b) => b.close()))
check(errs.length === 0, `no page errors (${errs.length})`)
console.log(ok ? '\nALL PASS' : '\nSOME FAILED')
process.exit(ok ? 0 : 1)
