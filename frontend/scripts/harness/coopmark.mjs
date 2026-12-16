// coopmark.mjs [outDir] — THE MAP'S MARKS IN CO-OP (2026-12-16 — the user: "if an event starts make sure the map gets
// marked there, after the event it is reverted to where it was before; all co-op users can mark it and see the marked
// place and direction, not removed for other users"): Asha marks the map — Ravi sees it (its place, the compass's ◆) and
// keeps his own; Ravi marks — Asha's own unchanged, his drawn beside it; the host calls an event — both GPSes to its
// start; it ends (nobody entered) — each GPS back to its own mark; Kiran joining sees both; Asha clears hers — gone
// for the others, Ravi's kept. Needs the server (cargo run --release) and the dev server.   env: PORT (5200)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const dir = process.argv[2] || 'vg/coopmark'
fs.mkdirSync(dir, { recursive: true })
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const BASE = `http://localhost:${process.env.PORT || 5200}`
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (c, w, d = '') => { console.log(`${c ? 'PASS' : 'FAIL'}  ${w}${d !== '' ? `  (${d})` : ''}`); if (!c) ok = false; return c }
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
  await p.evaluate(() => window.__oth.setEvents?.(true))
  await sleep(2500)
  return p
}
const wp = (p) => p.evaluate(() => { const w = window.__oth.guide.waypoint; return w ? { x: Math.round(w.x), z: Math.round(w.z), name: w.name } : null })
const theirs = (p) => p.evaluate(() => window.__oth.sharedMarks())
const compass = (p) => p.evaluate(() => [...document.querySelectorAll('.oth-compass .oth-mark-wp')].map((e) => ({ colour: e.style.color, shown: e.style.display !== 'none' })))
const at = (p, x, z) => p.evaluate((x, z) => window.__oth.markAt(x, z), x, z)
const near = (w, x, z) => !!w && Math.abs(w.x - x) < 2 && Math.abs(w.z - z) < 2
try {
  const [asha, ravi, kiran] = await Promise.all(['Asha', 'Ravi', 'Kiran'].map((name) => api('POST', '/v1/players', { name })))
  const W = await api('POST', '/v1/worlds', { name: 'Marks', visibility: 'invite' }, asha.token)
  await api('POST', '/v1/worlds/join', { code: W.code }, ravi.token)
  await api('POST', '/v1/worlds/join', { code: W.code }, kiran.token)
  const A = await direct(asha, W.id, 'Asha'), R = await direct(ravi, W.id, 'Ravi')
  const sidA = await A.evaluate(() => window.__oth.coop.session.me.sid), sidR = await R.evaluate(() => window.__oth.coop.session.me.sid)
  const ca = await A.evaluate(() => { const c = window.__oth.car.pos; return { x: c.x, z: c.z } })
  // (marks off the start's pad, ~600 m apart — neither reached by standing there)
  const MA = [Math.round(ca.x + 900), Math.round(ca.z + 300)], MR = [Math.round(ca.x - 700), Math.round(ca.z + 800)]
  // 1. Asha's mark: Ravi sees it, in Asha's colour, on his compass too; his own GPS untouched
  await at(A, ...MA); await sleep(1500)
  let tr = await theirs(R)
  check(tr.length === 1 && tr[0].sid === sidA && near(tr[0], ...MA), "Ravi sees Asha's mark where she set it", JSON.stringify(tr))
  check((await wp(R)) === null, "Ravi's own GPS untouched by it")
  check((await compass(R)).filter((c) => c.colour).length === 1, "Asha's ◆ on Ravi's compass, in her colour", JSON.stringify(await compass(R)))
  // 2. Ravi's mark: Asha keeps hers, sees his beside it
  await at(R, ...MR); await sleep(1500)
  check(near(await wp(A), ...MA), "Asha's own mark kept when Ravi marks", JSON.stringify(await wp(A)))
  let ta = await theirs(A)
  check(ta.length === 1 && ta[0].sid === sidR && near(ta[0], ...MR), "Asha sees Ravi's mark", JSON.stringify(ta))
  check(near(await wp(R), ...MR) && (await theirs(R)).length === 1, 'Ravi has his own and sees hers')
  await A.screenshot({ path: `${dir}/1-two-marks.png` })
  await A.evaluate(() => window.__oth.mapView.toggle()); await sleep(800); await A.screenshot({ path: `${dir}/2-map.png` }); await A.evaluate(() => window.__oth.mapView.toggle())
  // 3. an event: both GPSes to its start; done — each back to its own
  const called = await A.evaluate(() => window.__oth.coop.session.callEvent('race').then(() => 'called', (e) => e.message))
  check(called === 'called', 'Asha (host) calls a race', called)
  await Promise.all([A, R].map((p) => p.waitForFunction(() => window.__oth.events?.state?.phase === 'call', { timeout: 15000, polling: 200 }).catch(() => {})))
  await sleep(1500)
  const wa = await wp(A), wr = await wp(R)
  check(!!wa && /the start/.test(wa.name) && !!wr && /the start/.test(wr.name) && wa.x === wr.x && wa.z === wr.z, "the event's start on both GPSes", `${JSON.stringify(wa)} ${JSON.stringify(wr)}`)
  check((await theirs(A)).length === 1 && (await theirs(R)).length === 1, "the others' marks still drawn meanwhile")
  await A.screenshot({ path: `${dir}/3-event.png` })
  const over = await Promise.all([A, R].map((p) => p.waitForFunction(() => !window.__oth.events?.state, { timeout: 150000, polling: 300 }).then(() => true, () => false)))
  check(over.every(Boolean), 'the race over (nobody entered)')
  await sleep(1500)
  check(near(await wp(A), ...MA), "Asha's GPS back to her own mark", JSON.stringify(await wp(A)))
  check(near(await wp(R), ...MR), "Ravi's GPS back to his own mark", JSON.stringify(await wp(R)))
  // 4. a newcomer sees both
  const K = await direct(kiran, W.id, 'Kiran'); await sleep(2000)
  const tk = await theirs(K)
  check(tk.length === 2 && tk.some((m) => m.sid === sidA && near(m, ...MA)) && tk.some((m) => m.sid === sidR && near(m, ...MR)), 'Kiran, joining, sees both marks', JSON.stringify(tk))
  // 5. Asha clears hers: gone for the others, Ravi's kept
  await at(A, null); await sleep(1500)
  tr = await theirs(R); const tk2 = await theirs(K)
  check(tr.length === 0 && tk2.length === 1 && tk2[0].sid === sidR, "Asha's cleared: gone for Ravi and Kiran, Ravi's kept", `${JSON.stringify(tr)} ${JSON.stringify(tk2)}`)
  check(near(await wp(R), ...MR), "Ravi's own mark untouched")
  // 6. Ravi leaves: his mark gone with him
  await browsers[1].close(); await sleep(4000)
  check((await theirs(K)).length === 0 && (await theirs(A)).length === 0, "Ravi gone: his mark gone with him", JSON.stringify(await theirs(K)))
} catch (e) { console.log('ERROR', e.stack); ok = false }
check(!errs.length, 'no page errors', errs.slice(0, 3).join(' | '))
for (const b of browsers) await b.close().catch(() => {})
console.log(ok ? 'ALL PASS' : 'SOME FAILED')
process.exit(ok ? 0 : 1)
