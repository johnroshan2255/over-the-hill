// CO-OP AND THE PLANE (Plane.ts — docs/PLANE.md §9): two players in one world; A boards the Kestrel and flies it past
// B — B must see A's plane where A's is (the pose's kind 7, Remotes.ts draws a copy of the Kestrel), turned as it flies;
// A lands... (put down by the harness) and gets out: B sees A on foot again, the plane gone from A's pose.
//   node scripts/harness/coopplane.mjs <outdir>     env: PORT (the dev server, 5200), TIER (low), W / H (1280×720)
// Needs: `npm run dev` and the server (`cd backend && cargo run --release`).
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const out = process.argv[2] ?? 'coopshots'
fs.mkdirSync(out, { recursive: true })
const PORT = process.env.PORT || 5200, BASE = `http://localhost:${PORT}`
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const W = Number(process.env.W || 1280), H = Number(process.env.H || 720)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const api = async (method, path, body, token) => {
  const r = await fetch(BASE + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined })
  const j = await r.json().catch(() => null)
  if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${JSON.stringify(j)}`)
  return j
}

// the two players and their world (as the CO-OP screen does it)
const A = await api('POST', '/v1/players', { name: 'Asha' }), B = await api('POST', '/v1/players', { name: 'Ravi' })
const world = await api('POST', '/v1/worlds', { name: 'Harness valley', map: 'valley' }, A.token)
await api('POST', '/v1/worlds/join', { code: world.code }, B.token)
console.log(`world ${world.name} · code ${world.code}`)

const browser = await puppeteer.launch({
  executablePath: CHROME, headless: 'new',
  args: [`--use-angle=${ANGLE}`, '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', `--window-size=${W},${H}`, '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'],
  defaultViewport: { width: W, height: H },
})
const open = async (who) => {
  const ctx = await browser.createBrowserContext() // (its own storage: its own account)
  const page = await ctx.newPage()
  page.on('pageerror', (e) => console.log(`[${who.name} pageerror]`, e.message))
  page.on('console', (m) => { const t = m.text(); if (/error|co-op/i.test(t)) console.log(`[${who.name}]`, t.slice(0, 400)) })
  await page.evaluateOnNewDocument((acct) => localStorage.setItem('overhill.player.v1', JSON.stringify(acct)), { id: who.id, name: who.name, token: who.token })
  await page.goto(`${BASE}/?coop=${world.id}&tier=${process.env.TIER || 'low'}&hour=12&time=0&save=0&dpr=fixed${process.env.EXTRA || ""}`, { waitUntil: 'load' })
  await page.waitForFunction(() => window.__oth?.ready && window.__oth.coop, { timeout: 120_000, polling: 250 })
  return page
}
const pa = await open(A)
const pb = await open(B)
await sleep(2500) // (the walkers' and the bikes' models, the first poses)

const state = (p) => p.evaluate(() => {
  const o = window.__oth, c = o.car
  return { me: [c.pos.x, c.pos.y, c.pos.z].map((v) => +v.toFixed(2)), others: o.coop.remotes.list.map((r) => ({ name: r.name, x: +r.x.toFixed(2), z: +r.z.toFixed(2) })), rtt: Math.round(o.coop.session.rtt), sid: o.coop.session.me.sid }
})

const check = (c, what, d = '') => { console.log(`${c ? 'PASS' : 'FAIL'}  ${what}${d ? '  (' + d + ')' : ''}`); if (!c) ok = false }
let ok = true
await pa.waitForFunction(() => window.__oth.plane?.ready, { timeout: 120000 })
await pb.waitForFunction(() => window.__oth.plane?.ready, { timeout: 120000 })
// A: out of the car, into the plane; the plane put 40 m over B, 80 m back, flying at B at 45 m/s
await pa.evaluate(() => window.__oth.foot()); await sleep(3500)
const bp = await pb.evaluate(() => { const p = window.__oth.youPos(); return [p.x, p.y, p.z] })
await pa.evaluate(() => window.__oth.boardPlane())
await sleep(800)
await pa.evaluate((bp) => {
  const s = window.__oth.plane.sim
  s.p.x = bp[0]; s.p.y = bp[1] + 45; s.p.z = bp[2] + 160
  s.v.x = 0; s.v.y = 0; s.v.z = -45
  s.q = { x: 0, y: 0, z: 0, w: 1 }
  s.w.x = s.w.y = s.w.z = 0
  s.airborne = 5; s.wheelAir.fill(5); s.ctl.throttle = 0.75; s.engine = true; s.jumped()
}, bp)
await sleep(2200)
const look = async () => {
  const a = await pa.evaluate(() => { const p = window.__oth.plane.pos; return [p.x, p.y, p.z] })
  const r = await pb.evaluate(() => { const r = window.__oth.coop.remotes.list.find((o) => o.name === 'Asha'); return r ? [r.x, r.z] : null })
  const shown = await pb.evaluate(() => { const av = [...window.__oth.coop.remotes.avatars.values()][0]; return av ? { kind: av.kind, plane: !!av.plane, visible: !!av.plane?.root.visible, y: av.plane ? +av.plane.root.position.y.toFixed(1) : null } : null })
  return { a, r, shown }
}
const l1 = await look()
console.log('A flies', JSON.stringify(l1))
check(l1.shown?.kind === 7 && l1.shown.plane && l1.shown.visible, "B draws A's plane (kind 7)", JSON.stringify(l1.shown))
check(!!l1.r && Math.hypot(l1.r[0] - l1.a[0], l1.r[1] - l1.a[2]) < 12, "B sees A's plane where A's is (≤ 12 m at 45 m/s — the tick's delay)", l1.r ? `${Math.hypot(l1.r[0] - l1.a[0], l1.r[1] - l1.a[2]).toFixed(1)} m` : '')
// B's camera: from where B stands, looking at A's plane as B draws it
await pb.evaluate(() => { const av = [...window.__oth.coop.remotes.avatars.values()][0], p = av.plane.root.position, me = window.__oth.youPos(); window.__oth.camAt([me.x + 6, me.y + 3, me.z + 8, p.x, p.y, p.z]) })
await sleep(400)
await pb.screenshot({ path: `${out}/b_sees_a_plane.png` })
await sleep(1200)
await pb.evaluate(() => { const av = [...window.__oth.coop.remotes.avatars.values()][0], p = av.plane.root.position, me = window.__oth.youPos(); window.__oth.camAt([me.x + 6, me.y + 3, me.z + 8, p.x, p.y, p.z]) })
await sleep(300)
await pb.screenshot({ path: `${out}/b_sees_a_plane2.png` })
await pb.evaluate(() => window.__oth.camAt())
// A: put down on the ground and out — B sees A on foot, no plane
await pa.evaluate(() => { const o = window.__oth, s = o.plane.sim, p = o.youPos(); o.plane.reset(); })
await sleep(1500)
await pa.evaluate(() => window.__oth.leavePlane())
// (the climb-out's clip first — shown to the others as it plays since 2026-12-12, the door's kind: then on foot)
let l2 = null
for (let i = 0; i < 40; i++) { await sleep(250); l2 = await look(); if (l2.shown?.kind === 0) break }
await sleep(500); l2 = await look()
console.log('A out', JSON.stringify(l2))
check(l2.shown?.kind === 0 && !l2.shown.visible, "A on foot again: B draws A walking, the plane copy hidden", JSON.stringify(l2.shown))
console.log(ok ? '\nall passed' : '\nFAILED')
await browser.close()
process.exit(ok ? 0 : 1)
