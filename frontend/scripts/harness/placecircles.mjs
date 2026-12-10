// placecircles.mjs [outDir] — THE YELLOW CIRCLES (Marker.ts — 2026-12-10, the user: "add a yellow circle around the
// crate like we have in garage, and do that in all the places we discover, so to discover you need to go into that
// circle"):
//   1  every place to find has a spot for its circle (PlaceMarks.settle) — how many, and those with none (found near)
//   2  at a place: 25 m off it (inside the old 40 m) it is NOT found; its circle drawn
//   3  the car driven into the circle: found (the toast), the circle gone
//   4  a crate: its circle round it, the reach its button comes up in
//   5  a garage's circle as it was
//   node scripts/harness/placecircles.mjs <outdir>   env: PORT (5200) TIER (low)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const out = process.argv[2] ?? 'placecircleshots'
fs.mkdirSync(out, { recursive: true })
const PORT = process.env.PORT || 5200
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (c, what) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${what}`); if (!c) ok = false }
const b = await puppeteer.launch({ executablePath: process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'), headless: 'new', protocolTimeout: 900000, args: [`--use-angle=${process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'}`, '--ignore-gpu-blocklist', '--window-size=1280,720', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
const errs = []
p.on('pageerror', (e) => { errs.push(e.message); console.log('[pageerror]', e.message) })
await p.goto(`http://localhost:${PORT}/?hour=12&time=0&weather=clear&sound=0&tour=0&tips=0&save=0&tier=${process.env.TIER || 'low'}&solorace=0&intro=0&dpr=fixed`, { waitUntil: 'load', timeout: 120000 })
await p.waitForFunction(() => window.__oth?.ready, { timeout: 600000, polling: 500 })
await p.waitForFunction(() => window.__oth.outlandPlaced !== false, { timeout: 600000, polling: 1000 }).catch(() => {})
await sleep(3000)
const put = (x, z, h) => p.evaluate((x, z, h) => { const o = window.__oth; o.car.physics.follow(x, z); o.car.placeAt(x, z, h) }, x, z, h)

// 1. every place's spot
const all = await p.evaluate(() => {
  const o = window.__oth, pm = o.placeMarks, lm = o.world.landmarks
  const rows = []
  let ms = 0
  for (const l of lm.list) {
    if (l.kind === 'shop' || lm.noFind?.(l)) continue
    const t0 = performance.now(), m = pm.settle(l, false)
    ms = Math.max(ms, performance.now() - t0)
    rows.push({ id: l.id, name: l.name, kind: l.kind, r: l.r, x: l.x, z: l.z, m: m ? { x: m.x, z: m.z, off: Math.hypot(m.x - l.x, m.z - l.z) } : null })
  }
  return { rows, ms }
})
const none = all.rows.filter((r) => !r.m)
check(all.rows.length > 20 && none.length < all.rows.length * 0.2, `${all.rows.length} places to find: ${all.rows.length - none.length} with a circle, ${none.length} found by coming near (the slowest settle ${all.ms.toFixed(1)} ms)`)
if (none.length) console.log('  no circle:', none.map((r) => `${r.name} (${r.kind}, r ${r.r})`).join(' · '))
const offs = all.rows.filter((r) => r.m).map((r) => r.m.off / Math.max(1, r.r))
console.log(`  the circle from the middle: median ${offs.sort((a, b) => a - b)[offs.length >> 1]?.toFixed(2)} × the place's radius`)

// 2. a place: 25 m from its circle (on its way in), not found
const pick = all.rows.filter((r) => r.m && ['cabin', 'ruin', 'shack', 'camp', 'ghost', 'ranger', 'sawmill', 'wreck'].includes(r.kind)).sort((a, b) => a.r - b.r)[0] ?? all.rows.find((r) => r.m)
console.log(`  the place: ${pick.name} (${pick.kind}, r ${pick.r}) — its circle ${pick.m.off.toFixed(1)} m from its middle`)
const approach = await p.evaluate((pk) => {
  // (a spot 25 m from the circle, on open ground, facing it)
  const m = window.__oth.world.map
  for (let i = 0; i < 24; i++) {
    const a = i * 0.2618, x = pk.m.x + Math.sin(a) * 25, z = pk.m.z + Math.cos(a) * 25
    if (m.waterLevel(x, z) !== null) continue
    if (Math.abs(m.height(x, z) - m.height(pk.m.x, pk.m.z)) > 6) continue
    if (window.__oth.world.trees.nearest(x, z, 3)) continue
    return { x, z, h: Math.atan2(x - pk.m.x, z - pk.m.z) }
  }
  return null
}, pick)
await put(approach.x, approach.z, approach.h)
await sleep(3500)
let st = await p.evaluate((id) => { const o = window.__oth, m = o.placeMarks.marks.get(id); return { found: o.world.landmarks.found.has(id), mark: m ? { x: m.x, z: m.z, sure: m.sure, drawn: !!m.mesh, visible: !!m.mesh?.visible } : m, car: [o.car.pos.x, o.car.pos.z] } }, pick.id)
const dPlace = Math.hypot(st.car[0] - pick.x, st.car[1] - pick.z)
check(!st.found && st.mark?.drawn, `${dPlace.toFixed(0)} m from its middle (within the old ${(pick.r + 40).toFixed(0)}): not found, its circle drawn (${JSON.stringify(st.mark)})`)
await p.screenshot({ path: `${out}/2-place-circle.png` })
// (from 12 m off it, looking at it: drawn, seen)
await p.evaluate((m, c) => { const o = window.__oth, dx = c[0] - m.x, dz = c[1] - m.z, d = Math.hypot(dx, dz), ex = m.x + dx / d * 12, ez = m.z + dz / d * 12; o.camAt([ex, o.world.map.height(ex, ez) + 4, ez, m.x, o.world.map.height(m.x, m.z) + 0.6, m.z]) }, st.mark, st.car)
await sleep(800)
const seen = await p.evaluate((id) => !!window.__oth.placeMarks.marks.get(id)?.mesh?.visible, pick.id)
check(seen, 'looked at from 12 m: the circle seen')
await p.screenshot({ path: `${out}/2b-place-circle-near.png` })
await p.evaluate(() => window.__oth.camAt())
// 3. DRIVEN into the circle (W, at full throttle from where it stood — through it at speed: found every frame)
await put(approach.x, approach.z, approach.h)
await sleep(1500)
await p.keyboard.down('KeyW')
let kmh = 0
const tD = Date.now()
while (Date.now() - tD < 12000) {
  const q = await p.evaluate((id) => ({ found: window.__oth.world.landmarks.found.has(id), kmh: window.__oth.car.speedKmh }), pick.id)
  kmh = Math.max(kmh, q.kmh)
  if (q.found) break
  await sleep(50)
}
await p.keyboard.up('KeyW')
console.log(`  driven at up to ${kmh.toFixed(0)} km/h`)
await sleep(800)
st = await p.evaluate((id) => { const o = window.__oth, m = o.placeMarks.marks.get(id); return { found: o.world.landmarks.found.has(id), drawn: !!m?.mesh, toast: [...document.querySelectorAll('.oth-toast, .oth-msg, #oth-toast')].map((e) => e.textContent).join(' | ') } }, pick.id)
check(st.found && !st.drawn, `in the circle: found, the circle gone (toast: "${st.toast}")`)
await p.screenshot({ path: `${out}/3-found.png` })

// 4. a crate: near the first crate place, its circle
const crate = await p.evaluate(() => { const c = window.__oth.crates; return c ? c.spots.filter((s) => s.state === 0).map((s) => ({ id: s.id, tx: s.tx, tz: s.tz, nx: s.nx, nz: s.nz })).slice(0, 40) : [] })
let got = null
for (const c of crate) {
  await put(c.tx - c.nz * 12, c.tz + c.nx * 12, Math.atan2(c.nz, -c.nx))
  await sleep(1800)
  const s = await p.evaluate((id) => { const s = window.__oth.crates.spots.find((q) => q.id === id); return { state: s.state, x: s.x, y: s.y, z: s.z, ring: !!s.ring, mesh: !!s.mesh } }, c.id)
  if (s.state === 1 && s.ring) { got = s; break }
}
check(!!got, `a crate standing with its circle (${JSON.stringify(got)})`)
if (got) {
  // (from 8 m off, looking at it)
  await p.evaluate((g) => { const o = window.__oth, gy = o.world.map.height(g.x + 8, g.z + 5); o.camAt([g.x + 8, gy + 3.2, g.z + 5, g.x, g.y + 0.5, g.z]) }, got)
  await sleep(700)
  await p.screenshot({ path: `${out}/4-crate-circle.png` })
  await p.evaluate(() => window.__oth.camAt())
}
// 5. a garage's circle
const shop = await p.evaluate(() => { const s = window.__oth.shops?.list?.[0] ?? null; return s ? { x: s.mark.x, z: s.mark.z, lx: s.l.x, lz: s.l.z } : null })
if (shop) {
  await p.evaluate((s) => { const o = window.__oth, dx = s.x - s.lx, dz = s.z - s.lz, d = Math.hypot(dx, dz), ex = s.x + dx / d * 11, ez = s.z + dz / d * 11, gy = o.world.map.height(ex, ez); o.camAt([ex, gy + 4, ez, s.x, o.world.map.height(s.x, s.z) + 0.5, s.z]) }, shop)
  await sleep(900)
  await p.screenshot({ path: `${out}/5-garage-circle.png` })
  await p.evaluate(() => window.__oth.camAt())
} else console.log('  (no garage handle — the shot skipped)')
check(errs.length === 0, `no page errors${errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''}`)
await b.close()
console.log(ok ? 'all passed' : 'FAILED')
process.exit(ok ? 0 : 1)
