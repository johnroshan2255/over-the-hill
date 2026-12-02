// CO-OP: NOTHING POPS (2026-12-03 — the user: "car pop up issue and all"). A gets out of the jeep and back in, three
// times; then boards the Kestrel, rolls it off its bay, gets out and back in. B watches A's car and plane EVERY FRAME:
// each is drawn from the moment it's there to the end — never gone for a frame and back (Session.ts Track.end: a
// parked car's track that stopped coming is drawn till the drawn time reaches its end, not dropped the instant the
// packet came while A was still drawn on foot ~100 ms behind).
//   node scripts/harness/coopblink.mjs      env: PORT (the dev server, 5200)
// Needs: `npm run dev` and the server (`cd backend && cargo run --release`).
import puppeteer from 'puppeteer-core'

const PORT = process.env.PORT || 5200, BASE = `http://localhost:${PORT}`
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const api = async (method, path, body, token) => {
  const r = await fetch(BASE + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined })
  const j = await r.json().catch(() => null)
  if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${JSON.stringify(j)}`)
  return j
}
const A = await api('POST', '/v1/players', { name: 'Asha' }), B = await api('POST', '/v1/players', { name: 'Ravi' })
const world = await api('POST', '/v1/worlds', { name: 'Harness valley', map: 'valley' }, A.token)
await api('POST', '/v1/worlds/join', { code: world.code }, B.token)

const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], defaultViewport: { width: 960, height: 540 } })
const errs = []
const open = async (who) => {
  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errs.push(`${who.name}: ${e.message}`))
  await page.evaluateOnNewDocument((acct) => localStorage.setItem('overhill.player.v1', JSON.stringify(acct)), { id: who.id, name: who.name, token: who.token })
  // (both beside the Kestrel on Stillwater Field)
  await page.goto(`${BASE}/?coop=${world.id}&tier=low&hour=12&time=0&save=0&dpr=fixed&at=plane`, { waitUntil: 'load' })
  await page.waitForFunction(() => window.__oth?.ready && window.__oth.coop && window.__oth.plane?.ready, { timeout: 180_000, polling: 250 })
  return page
}
const pa = await open(A), pb = await open(B)
await sleep(3000)

// B: A's avatar each frame — its car drawn (driven or parked), its plane drawn (flown or left away from its bay)
await pb.evaluate(() => {
  const R = window.__oth.coop.remotes
  window.__log = []
  const tick = () => {
    const a = [...R.avatars.values()][0]
    if (a) window.__log.push({ t: performance.now(), kind: a.kind, car: !!a.car.root.userData.on, plane: !!a.plane?.root.visible })
    requestAnimationFrame(tick)
  }
  tick()
})
const mark = (what) => pb.evaluate((w) => window.__log.push({ mark: w }), what)
const press = async (n, what) => { await mark(what); await pa.evaluate(() => window.__oth.foot()); await sleep(n) }

// the car: out and in, three times
for (let i = 0; i < 3; i++) { await press(3500, `out ${i}`); await press(3500, `in ${i}`) }
// the plane: in, rolled 120 m along the strip off its bay, out, back in
await mark('plane in'); await pa.evaluate(() => window.__oth.boardPlane()); await sleep(1500)
await pa.evaluate(() => { const s = window.__oth.plane.sim, f = { x: -Math.sin(s.heading), z: -Math.cos(s.heading) }; s.p.x += f.x * 120; s.p.z += f.z * 120; s.v.x = s.v.y = s.v.z = 0; s.jumped() })
await sleep(2500)
await mark('plane out'); await pa.evaluate(() => window.__oth.leavePlane()); await sleep(4500)
await mark('plane in again'); await pa.evaluate(() => window.__oth.boardPlane()); await sleep(3000)
await mark('end')

const log = await pb.evaluate(() => window.__log)
let ok = true
const check = (c, what, d = '') => { console.log(`${c ? 'PASS' : 'FAIL'}  ${what}${d ? '  (' + d + ')' : ''}`); if (!c) ok = false }
// a BLINK: drawn, then not for some frames, then drawn again
const blinks = (key, from, to) => {
  let seen = false, gap = 0, out = []
  let on = false
  for (const e of log.slice(from, to)) {
    if (e.mark) continue
    if (e[key]) { if (seen && gap) out.push(gap); seen = true; gap = 0; on = true }
    else if (seen) { gap++; on = false }
  }
  return out
}
const at = (m) => log.findIndex((e) => e.mark === m)
const frames = log.filter((e) => !e.mark).length
console.log(`B drew ${frames} frames`)
const carB = blinks('car', 0, at('plane in'))
check(carB.length === 0, "A's car never blinks as A gets out and back in (3×)", carB.length ? `gone ${carB.join(', ')} frames` : 'drawn every frame')
const kinds = new Set(log.slice(0, at('plane in')).filter((e) => !e.mark).map((e) => e.kind))
check(kinds.has(0) && kinds.has(1), 'B saw A both on foot and driving', [...kinds].join(','))
const planeB = blinks('plane', at('plane in'), log.length)
check(planeB.length === 0, "A's plane never blinks as A gets out away from its bay and back in", planeB.length ? `gone ${planeB.join(', ')} frames` : 'drawn every frame')
check(log.slice(at('plane in again')).some((e) => e.plane), "B sees A's plane at the end")
check(errs.length === 0, 'no page errors', errs.slice(0, 2).join(' | '))
await browser.close()
process.exit(ok ? 0 : 1)
