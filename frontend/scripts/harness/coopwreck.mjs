// ANOTHER PLAYER'S PLANE WRECKED (co-op — docs/PLANE.md § The wreck; Plane.copy, PlaneWreck.ts): A dives the Kestrel
// into Stillwater Field; B, standing off, must see A's copy GO UP — 0.4 s after its `pdmg` gains the wreck: the parts
// thrown round it and lying at rest (none under the ground), the hull charred, the fire. Then C comes in LATE: the wreck
// lying there already, the pieces at rest at once, no fire. Then A mends it (R): on B's and C's screens the pieces gone.
//   node scripts/harness/coopwreck.mjs <outdir>     env: PORT (the dev server, 5200), TIER (low)
// Needs: `npm run dev` and the server (`cd backend && cargo run --release`).
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const out = process.argv[2] ?? 'coopshots'
fs.mkdirSync(out, { recursive: true })
const PORT = process.env.PORT || 5200, BASE = `http://localhost:${PORT}`
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const W = 1280, H = 720
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const api = async (method, path, body, token) => {
  const r = await fetch(BASE + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined })
  const j = await r.json().catch(() => null)
  if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${JSON.stringify(j)}`)
  return j
}
const A = await api('POST', '/v1/players', { name: 'Asha' }), B = await api('POST', '/v1/players', { name: 'Ravi' }), C = await api('POST', '/v1/players', { name: 'Meera' })
const world = await api('POST', '/v1/worlds', { name: 'Harness valley', map: 'valley' }, A.token)
for (const P of [B, C]) await api('POST', '/v1/worlds/join', { code: world.code }, P.token)
const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 600000, args: [`--use-angle=${ANGLE}`, '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', `--window-size=${W},${H}`, '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], defaultViewport: { width: W, height: H } })
let errs = 0
const open = async (who) => {
  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  page.on('pageerror', (e) => { errs++; console.log(`[${who.name} pageerror]`, e.message) })
  page.on('console', (m) => { const t = m.text(); if (/error/i.test(t) && !/AudioContext/.test(t)) console.log(`[${who.name}]`, t.slice(0, 300)) })
  await page.evaluateOnNewDocument((acct) => localStorage.setItem('overhill.player.v1', JSON.stringify(acct)), { id: who.id, name: who.name, token: who.token })
  await page.goto(`${BASE}/?coop=${world.id}&tier=${process.env.TIER || 'low'}&hour=12&time=0&save=0&dpr=fixed&tour=0&tips=0`, { waitUntil: 'load' })
  await page.waitForFunction(() => window.__oth?.ready && window.__oth.coop && window.__oth.plane?.ready, { timeout: 300_000, polling: 250 })
  return { page, ctx }
}
let ok = true
const check = (v, what, d = '') => { console.log(`${v ? 'PASS' : 'FAIL'}  ${what}${d ? '  (' + d + ')' : ''}`); if (!v) ok = false }
/** what this page draws of A's plane: its copy's wreck — the pieces (where, at rest), the hull's charred meshes */
const seen = (p) => p.evaluate(() => {
  const o = window.__oth, m = o.world.map, av = [...o.coop.remotes.avatars.values()].find((x) => x.plane)
  if (!av) return null
  const pl = av.plane, R = pl.root.position, own = new Set()
  o.plane.root.traverse((x) => { if (x.isMesh) own.add(x.geometry) })
  let meshes = 0, charred = 0
  pl.root.traverse((x) => { if (x.isMesh && x.geometry?.attributes?.glow) { meshes++; if (!own.has(x.geometry)) charred++ } })
  const pcs = pl.debris.children.map((g) => ({ dy: g.position.y - m.height(g.position.x, g.position.z), far: Math.hypot(g.position.x - R.x, g.position.z - R.z), x: g.position.x, z: g.position.z }))
  return { kind: av.kind, shown: pl.root.visible, x: +R.x.toFixed(1), z: +R.z.toFixed(1), agl: +(R.y - m.height(R.x, R.z)).toFixed(2), pdmg: av.r.pdmg, pieces: pcs.length, under: pcs.filter((d) => d.dy < -0.05).length, spread: +Math.max(0, ...pcs.map((d) => d.far)).toFixed(1), meshes, charred, xs: pcs.map((d) => [+d.x.toFixed(1), +d.z.toFixed(1)]) }
})
const ours = (p) => p.evaluate(() => {
  const o = window.__oth, pl = o.plane, s = pl.sim, m = o.world.map
  const far = Math.max(0, ...pl.wreck.pieces.map((d) => Math.hypot(d.p.x - s.p.x, d.p.z - s.p.z)))
  return { wreck: s.wrecked, blown: pl.wreck.blown, spread: +far.toFixed(1), x: +s.p.x.toFixed(1), z: +s.p.z.toFixed(1), agl: +(s.p.y - m.height(s.p.x, s.p.z)).toFixed(2), pieces: pl.wreck.pieces.length, xs: pl.wreck.pieces.map((d) => [+d.p.x.toFixed(1), +d.p.z.toFixed(1)]) }
})
const look = async (p, name, d, h) => {
  await p.evaluate((d, h) => {
    const o = window.__oth, av = [...o.coop.remotes.avatars.values()].find((x) => x.plane), m = o.world.map
    if (!av) return
    const R = av.plane.root.position
    const x = R.x + d, z = R.z + d, dy = m.height(x, z) + h - R.y
    o.view(x, z, h, Math.atan2(d, d), -Math.atan2(dy, Math.SQRT2 * d))
  }, d, h)
  await sleep(600)
  await p.screenshot({ path: `${out}/${name}.png` })
}

const a = await open(A), b = await open(B)
const pa = a.page, pb = b.page
await sleep(2500)
await pa.evaluate(() => window.__oth.foot()); await sleep(3000)
await pa.evaluate(() => { window.__oth.plane.reset(); window.__oth.boardPlane() }); await sleep(2500)
// (B stood 60 m off A's plane, on foot)
await pb.evaluate(() => {
  const o = window.__oth, av = [...o.coop.remotes.avatars.values()].find((x) => x.plane)
  const R = av.plane.root.position
  o.foot?.(); o.hero.appear(R.x + 60, R.z + 20, 0); o.footCam()
})
await sleep(3000)
check(!!(await seen(pb)), 'B draws A\'s plane')
// A: 70 m up, diving at ~47 m/s into the field (planewreck.mjs's dive)
await pa.evaluate(() => {
  const s = window.__oth.plane.sim
  s.aids = 'off'
  const f = { x: -Math.sin(s.heading), z: -Math.cos(s.heading) }
  // (150 m on down the strip: every plane starts on the same spot, and a plane parked within 9 m of one's own isn't
  //  drawn — Remotes, "ours wins")
  s.p.x += f.x * 150; s.p.z += f.z * 150
  s.p.y = window.__oth.world.map.height(s.p.x, s.p.z) + 72
  s.v.x = f.x * 22; s.v.y = -42; s.v.z = f.z * 22
  const yaw = s.heading, pt = -35 * Math.PI / 180, cy = Math.cos(yaw / 2), sy = Math.sin(yaw / 2)
  s.q = { x: cy * Math.sin(pt / 2), y: sy * Math.cos(pt / 2), z: -sy * Math.sin(pt / 2), w: cy * Math.cos(pt / 2) }
  s.airborne = 2; s.wheelAir.fill(2); s.jumped()
})
let crash = null
for (let i = 0; i < 60 && !crash; i++) { await sleep(100); const s = await ours(pa); if (s.wreck) crash = s }
check(!!crash, 'A crashed', JSON.stringify(crash))
// B: the wreck bit arrives — the copy goes up 0.4 s later
let firstB = null, t0 = Date.now()
for (let i = 0; i < 60; i++) { await sleep(100); const s = await seen(pb); if (s?.pieces) { firstB = { ...s, ms: Date.now() - t0 }; break } }
console.log('B: blown', JSON.stringify({ ...firstB, xs: undefined }))
check(!!firstB, 'B sees A\'s plane go up', firstB ? `${firstB.ms} ms after A's crash was read` : 'never')
await sleep(1200); await look(pb, 'B_blast', 18, 7)
await sleep(9000)
const sa = await ours(pa), sb = await seen(pb)
console.log('A at 10 s', JSON.stringify({ ...sa, xs: undefined }))
console.log('B at 10 s', JSON.stringify({ ...sb, xs: undefined }))
check(sb && sb.pieces === sa.pieces, 'B: as many pieces as A threw', `${sb?.pieces} / ${sa.pieces}`)
check(sb && sb.under === 0, 'B: no piece under the ground', `${sb?.under}`)
check(sb && sb.charred > 0 && sb.charred === sb.meshes, 'B: A\'s hull charred', `${sb?.charred} of ${sb?.meshes} meshes`)
check(sa.spread < 30, 'A: the pieces round the wreck (GTA\'s ~5 … 25 m)', `${sa.spread} m out`)
check(sb && sb.spread < 30, 'B: the pieces round the wreck', `${sb?.spread} m out`)
// (how alike A's and B's pieces lie: each of B's nearest A's)
if (sb) { const d = sb.xs.map(([x, z]) => Math.min(...sa.xs.map(([u, w]) => Math.hypot(x - u, z - w)))); console.log('B\'s pieces from A\'s nearest (m)', d.map((v) => v.toFixed(1)).join(' ')) }
await look(pb, 'B_wreck_near', 12, 9)
await look(pb, 'B_wreck_far', 26, 30)
// C comes in late
const c = await open(C), pc = c.page
let sc = null
for (let i = 0; i < 120; i++) {
  await sleep(250); sc = await seen(pc); if (sc?.pieces) break
  if (i % 16 === 15) console.log('C waits', JSON.stringify(await pc.evaluate(() => {
    const o = window.__oth, ours = o.plane.pos
    return { ours: [+ours.x.toFixed(1), +ours.z.toFixed(1)], them: [...o.coop.remotes.avatars.values()].map((x) => { const t = x.r.tracks.get(3); return { kind: x.kind, plane: !!x.plane, pdmg: x.r.pdmg, slots: [...x.r.tracks.keys()], track: t ? Object.keys(t) : null, n: t?.n ?? t?.count ?? t?.samples?.length } }) }
  })))
}
console.log('C (late)', JSON.stringify({ ...sc, xs: undefined }))
check(sc && sc.pieces === sa.pieces && sc.under === 0, 'C (late): the wreck lying there, its pieces at rest', `${sc?.pieces} pieces, ${sc?.under} under`)
check(sc && sc.charred === sc.meshes && sc.charred > 0, 'C (late): the hull charred')
await look(pc, 'C_wreck_late', 12, 9)
// A mends it
await pa.evaluate(() => window.__oth.plane.reset())
await sleep(3000)
const mb = await seen(pb), mc = await seen(pc)
check(mb && mb.pieces === 0 && mb.charred === 0, 'B: mended — the pieces gone, the hull clean', JSON.stringify({ pieces: mb?.pieces, charred: mb?.charred }))
check(mc && mc.pieces === 0 && mc.charred === 0, 'C: mended — the pieces gone, the hull clean', JSON.stringify({ pieces: mc?.pieces, charred: mc?.charred }))
check(errs === 0, 'no page errors', `${errs}`)
console.log(ok ? 'ALL PASS' : 'SOME FAILED')
await browser.close()
process.exit(ok ? 0 : 1)
