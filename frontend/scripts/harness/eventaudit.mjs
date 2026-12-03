// eventaudit.mjs [outDir] — EVERY EVENT'S GROUND, IN THE GAME (2026-12-03, before going live): each course of each
// kind in proto/events.json, a car SET DOWN where the players will stop — the start ring's road at −12, −6, 0, +6,
// +12 m along it and 5 m to either side of its middle (a drop race: its grid's ten slots); a race's tower foot; a
// king's top — let settle, then watched 1.5 s more. A spot FAILS when the car ends more than 4 m from where it was put
// (pushed out of a rock, a house, a tree, or slid off a ledge), is still sliding (> 1.5 m in the 1.5 s), is in water,
// or ends upside down. A start fails when fewer than 4 of its 7 spots hold.
//   node scripts/harness/eventaudit.mjs <outdir>    env: PORT (5200), KINDS (race,climb,king,hide,convoy,drop), PAGES (3)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const out = process.argv[2] ?? 'eventaudit'
fs.mkdirSync(out, { recursive: true })
const PORT = process.env.PORT || 5200, BASE = `http://localhost:${PORT}`
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const EV = JSON.parse(fs.readFileSync(new URL('../../../proto/events.json', import.meta.url), 'utf8'))
const KINDS = (process.env.KINDS || 'race,climb,king,hide,convoy,drop').split(',')
const PAGES = +(process.env.PAGES || 3)

// (the jobs: a course's spots, each [x, z, heading | null, what])
const jobs = []
for (const kind of KINDS) for (const [i, c] of EV.courses[kind].entries()) {
  const job = { kind, i, name: c.name, start: c.start, spots: [], extra: [] }
  if (kind === 'drop') job.spots = c.grid.map((g, k) => [g[0], g[1], g[2], `slot ${k + 1}`])
  else job.spots = 'road' // (laid in the page: along the road through the start)
  // (a race's tower foot: where a driver stops — 9 m from the tower, on the side its road comes from)
  if (kind === 'race') { const l = c.points[c.points.length - 2] ?? c.start, dx = l[0] - c.tower.x, dz = l[1] - c.tower.z, n = Math.hypot(dx, dz) || 1; job.extra.push([c.tower.x + (dx / n) * 9, c.tower.z + (dz / n) * 9, Math.atan2(dx, dz), 'tower foot']) }
  if (kind === 'king') job.extra.push([c.top[0], c.top[1], null, 'the top'])
  jobs.push(job)
}
console.log(`${jobs.length} courses (${KINDS.join(', ')}), ${PAGES} pages`)

// (a browser each: tabs of one browser behind the first draw no frames — their car never moves)
const browsers = []
const errs = []
const open = async () => {
  const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 600000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], defaultViewport: { width: 640, height: 360 } })
  browsers.push(b)
  const p = (await b.pages())[0] ?? await b.newPage()
  p.on('pageerror', (e) => errs.push(e.message))
  await p.goto(`${BASE}/?tier=low&save=0&tour=0&hour=12&weather=clear&companion=off`, { waitUntil: 'load' })
  await p.waitForFunction(() => window.__oth?.ready && window.__oth.car.sim, { timeout: 240000, polling: 250 })
  await p.evaluate(() => window.__oth.drive(true))
  return p
}
const pages = []
for (let k = 0; k < PAGES; k++) pages.push(await open())

/** One spot: set down, settled, watched. */
const spot = (p, s) => p.evaluate(async (s) => {
  const o = window.__oth, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), P = o.car.root.position
  o.car.placeAt(s[0], s[1], s[2] ?? 0)
  // (its ground built under it and come down on it: until it's still, up to 8 s)
  let t = 0
  await sleep(700)
  while (t < 8000 && Math.abs(o.car.sim.speed) > 0.4) { await sleep(200); t += 200 }
  await sleep(500)
  const a = { x: P.x, z: P.z }
  await sleep(1500)
  const up = new o.camera.position.constructor(0, 1, 0).applyQuaternion(o.car.root.quaternion).y
  const off = Math.hypot(P.x - s[0], P.z - s[1]), slide = Math.hypot(P.x - a.x, P.z - a.z)
  const wet = o.world.map.waterAt(P.x, P.z) !== null && o.world.map.waterAt(P.x, P.z) > o.world.map.height(P.x, P.z) + 0.4
  const ok = off <= (s[4] ?? 4) && slide <= 1.5 && !wet && up > 0.5
  return { ok, off: +off.toFixed(1), slide: +slide.toFixed(1), wet, up: +up.toFixed(2), at: [Math.round(P.x), Math.round(P.z)] }
}, s)

/** The road through a start: the trail point nearest it, and ±6 / ±12 m along that line; ±5 m across at the middle. */
const roadSpots = (p, st) => p.evaluate((st) => {
  const m = window.__oth.world.map.meta, L = [...(m.trails?.lines ?? []), ...(m.outland?.trails?.lines ?? [])]
  let bl = null, bk = 0, bd = 1e9
  for (const l of L) for (let k = 0; k < l.length; k++) { const d = Math.hypot(l[k][0] - st[0], l[k][1] - st[1]); if (d < bd) { bd = d; bl = l; bk = k } }
  const a = bl[Math.max(0, bk - 2)], c = bl[Math.min(bl.length - 1, bk + 2)]
  let dx = c[0] - a[0], dz = c[1] - a[1]; const n = Math.hypot(dx, dz) || 1; dx /= n; dz /= n
  const h = Math.atan2(-dx, -dz), o = bl[bk]
  const s = [-12, -6, 0, 6, 12].map((d) => [o[0] + dx * d, o[1] + dz * d, h, `road ${d > 0 ? '+' : ''}${d} m`])
  s.push([o[0] - dz * 5, o[1] + dx * 5, h, 'left 5 m'], [o[0] + dz * 5, o[1] - dx * 5, h, 'right 5 m'])
  return { spots: s, roadOff: Math.round(bd) }
}, st)

const results = []
let next = 0
await Promise.all(pages.map(async (p0) => {
  let p = p0
  while (next < jobs.length) {
    const j = jobs[next++]
    let spots = j.spots, roadOff = 0
    const r = []
    try {
      if (spots === 'road') ({ spots, roadOff } = await roadSpots(p, j.start))
      for (const s of [...spots, ...j.extra]) r.push({ what: s[3], ...(await spot(p, s)) })
    } catch (e) {
      // (the browser gone — a crash: said, and a new one for the rest; this course again)
      console.log(`  (a page lost on ${j.kind} ${j.i}: ${e.message.slice(0, 80)} — a new one)`)
      errs.push(`lost on ${j.kind} ${j.i}`)
      await p.browser().close().catch(() => {})
      p = await open()
      jobs.push(j)
      continue
    }
    const main = r.slice(0, spots.length), good = main.filter((q) => q.ok).length
    const need = j.kind === 'drop' ? 8 : 4
    const extraOk = r.slice(spots.length).every((q) => q.ok)
    const pass = good >= need && extraOk && roadOff <= 25
    results.push({ ...j, spots: undefined, extra: undefined, good, of: main.length, roadOff, pass, r })
    console.log(`${pass ? 'ok  ' : 'BAD '} ${j.kind.padEnd(6)} ${String(j.i).padStart(2)} ${j.name.padEnd(36)} ${good}/${main.length} hold${roadOff > 25 ? ` · the road ${roadOff} m off` : ''}${r.filter((q) => !q.ok).map((q) => ` · ${q.what}: off ${q.off} slide ${q.slide}${q.wet ? ' WET' : ''}${q.up < 0.5 ? ' OVER' : ''}`).join('')}`)
  }
}))
fs.writeFileSync(`${out}/eventaudit.json`, JSON.stringify(results, null, 1))
const bad = results.filter((r) => !r.pass)
console.log(`\n${results.length - bad.length} of ${results.length} courses' ground holds; page errors: ${errs.length} ${[...new Set(errs)].join(' | ').slice(0, 300)}`)
for (const k of KINDS) { const rs = results.filter((r) => r.kind === k); console.log(`  ${k.padEnd(6)} ${rs.filter((r) => r.pass).length} / ${rs.length}`) }
for (const b of browsers) await b.close()
process.exit(bad.length || errs.length ? 1 : 0)
