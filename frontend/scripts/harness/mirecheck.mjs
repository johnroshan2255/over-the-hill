// mirecheck.mjs [outDir] — THE MIRES' DEPTH AND SPRAY, AND LOW RANGE (2026-12-03): the car set on the road 90 m before
// a mire, W held through it and out: its speed, the mud under it, how far its wheels are down in it (their contacts
// under the ground the terrain draws) and the brown water thrown up — stills from beside; it must come out the far
// side. Then LOW RANGE (4): taken at a stop, refused at speed, the drivetrain's ratio and the cockpit's lever with it.
//   node scripts/harness/mirecheck.mjs <outdir>    env: PORT (5200), MIRE_N (0), WET (0 … 1: the rain)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const out = process.argv[2] ?? 'mirecheck'
fs.mkdirSync(out, { recursive: true })
const PORT = process.env.PORT || 5200, BASE = `http://localhost:${PORT}`
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (c, what) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${what}`); if (!c) ok = false }
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--window-size=1280,720', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
const errs = []
p.on('pageerror', (e) => errs.push(e.message))
p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)) })
await p.goto(`${BASE}/?tier=high&hour=12&time=0&save=0&dpr=fixed&car=offroader${process.env.WET ? '&weather=rain' : '&weather=clear'}`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready && window.__oth.car.sim, { timeout: 180_000, polling: 250 })
await p.waitForFunction(() => window.__oth.world.map.mires.length > 0, { timeout: 60_000, polling: 500 }).catch(() => {})
await sleep(2000)

// ---- low range (4)
const D = () => p.evaluate(() => { const D = window.__oth.car.sim.drivetrain; return { low: D.lowRange, ratio: D.R.drive.low, kmh: +(Math.abs(window.__oth.car.sim.speed) * 3.6).toFixed(1) } })
const d0 = await D()
await p.keyboard.press('Digit4'); await sleep(300)
const d1 = await D()
check(d0.ratio > 1 && !d0.low && d1.low, `4 at a stop: low range in (${d1.ratio.toFixed(2)} : 1, at ${d0.kmh} km/h)`)
await p.keyboard.down('KeyW'); await sleep(3000)
const crawl = await D()
await p.keyboard.press('Digit4'); await sleep(300)
const d2 = await D()
await p.keyboard.up('KeyW')
check(d2.low && crawl.kmh > 3, `4 at ${crawl.kmh} km/h: refused (still low)`)
console.log(`   (in low range, 3 s of W: ${crawl.kmh} km/h)`)
await p.keyboard.down('Space'); await sleep(3000); await p.keyboard.up('Space')
await p.keyboard.press('Digit4'); await sleep(300)
check(!(await D()).low, '4 stopped again: high range')


// ---- the mire
const n = +(process.env.MIRE_N || 0)
const m = await p.evaluate((n) => {
  const o = window.__oth, M = o.world.map.mires[n], L = o.world.map.meta.outland.trails.lines
  if (!M) return null
  // (the road's point nearest its middle, then back along the road to 25 m outside its edge — aimed at that point)
  let bl = null, bk = 0, bd = 1e9
  for (const l of L) for (let k = 0; k < l.length; k++) { const d = Math.hypot(l[k][0] - M.x, l[k][1] - M.z); if (d < bd) { bd = d; bl = l; bk = k } }
  let k = bk
  while (k > 0 && Math.hypot(bl[k][0] - M.x, bl[k][1] - M.z) < M.r + 25) k--
  return { M, a: bl[k], b: bl[bk], c: bl[Math.min(bl.length - 1, bk + 12)] }
}, n)
check(!!m, `a mire to drive (${m ? `${m.M.x.toFixed(0)}, ${m.M.z.toFixed(0)}, r ${m.M.r.toFixed(0)} m` : 'none'})`)
if (m) {
  await p.evaluate((a, b) => { const o = window.__oth; o.drive(true); o.car.sim.place(a[0], o.world.map.height(a[0], a[1]) + 0.8, a[1], Math.atan2(-(b[0] - a[0]), -(b[1] - a[1]))) }, m.a, m.b)
  await sleep(2500)
  // (each sample: m from its middle, km/h, the mud under it, how far its tyres are down (cm, the four's mean))
  const S = () => p.evaluate((M) => {
    const o = window.__oth, P = o.car.root.position, sim = o.car.sim
    // (how far the ground each tyre stands on is under the collider's — the sim's bumps: the mud's sink, its ruts)
    const sunk = -(sim.bumpW[0] + sim.bumpW[1] + sim.bumpW[2] + sim.bumpW[3]) / 4
    return [Math.round(Math.hypot(P.x - M.x, P.z - M.z)), +(Math.abs(sim.speed) * 3.6).toFixed(0), +o.world.map.mudAt(P.x, P.z).toFixed(2), Math.round(sunk * 100), +Math.max(...sim.drivetrain.grips.map((g) => g.crr)).toFixed(2), +(sim.mixes[0].sink ?? 0).toFixed(3)]
  }, m.M)
  await p.keyboard.down('KeyW')
  const tr = []
  let shot = 0, minIn = Infinity, deepest = 0, entry = -1
  for (let k = 0; k < 120; k++) {
    await sleep(250)
    const t = await S()
    tr.push(t)
    if (t[2] > 0.3) { minIn = Math.min(minIn, t[1]); deepest = Math.max(deepest, t[3]); if (entry < 0) entry = tr[Math.max(0, tr.length - 2)][1] }
    if (t[2] > 0.5 && shot < 2) {
      // (a still from beside, 7 m off its right, at its wheels' height)
      await p.evaluate((i) => {
        const o = window.__oth, q = o.car.root.quaternion, P = o.car.root.position
        const at = o.camera.position.clone().set(6.5, 0.9, -1.5 + i * 4).applyQuaternion(q).add(P)
        o.view(at.x, at.z, at.y - o.world.map.height(at.x, at.z), Math.atan2(-(P.x - at.x), -(P.z - at.z)), -0.12)
      }, shot)
      await sleep(150)
      await p.screenshot({ path: `${out}/mire_side_${shot}.png` })
      await p.evaluate(() => window.__oth.drive(true))
      shot++
    }
    if (t[0] > m.M.r + 40 && tr.some((q) => q[2] > 0.3)) break
  }
  await p.keyboard.up('KeyW')
  console.log('   [m from its middle, km/h, mud, wheels down cm, crr, sink]:', tr.map((t) => t.join('/')).join(' '))
  const last = tr[tr.length - 1]
  check(tr.some((t) => t[2] > 0.5), 'drove into its thick mud')
  check(deepest >= 3 && deepest <= 25, `the wheels down in it (${deepest} cm at the deepest)`)
  check(last[0] > m.M.r && last[2] < 0.1, `out the far side (${last[0]} m from its middle, ${last[1]} km/h)`)
  check(minIn > 4, `never stuck in it (${minIn} km/h at the slowest in the mud)`)
  check(minIn < entry * 0.85, `slowed in it (${entry} km/h into it, ${minIn} at the slowest)`)
  // (STOPPED IN ITS MIDDLE — set down there, still — and W: it must pull out on its own)
  await p.evaluate((M, b, c) => { const o = window.__oth; o.car.sim.place(b[0], o.world.map.height(b[0], b[1]) + 0.7, b[1], Math.atan2(-(c[0] - b[0]), -(c[1] - b[1]))) }, m.M, m.b, m.c)
  await sleep(2500)
  await p.keyboard.down('KeyW')
  const tr2 = []
  for (let k = 0; k < 40; k++) { await sleep(500); const t = await S(); tr2.push(t); if (t[2] < 0.05 && t[0] > m.M.r) break }
  await p.keyboard.up('KeyW')
  console.log('   (from a stop in its middle:', tr2.map((t) => t.slice(0, 4).join('/')).join(' '), ')')
  const l2 = tr2[tr2.length - 1]
  check(l2[2] < 0.05, `pulled out of it from a stop (${l2[0]} m from its middle after ${tr2.length / 2} s, ${l2[1]} km/h)`)
}

check(errs.length === 0, `no page errors (${errs.length}) ${[...new Set(errs)].join(' | ').slice(0, 300)}`)
await b.close()
console.log(ok ? 'ALL PASS' : 'SOME FAILED')
process.exit(ok ? 0 : 1)
