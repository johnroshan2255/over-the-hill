// axleshot.mjs [outDir] [car,car …] — THE LIVE AXLES (2026-12-18 — the user: "make sure the axle looks real"): each
// car loaded (?car=<id>), its two axles there (loadModels `axles`), each drawn BETWEEN ITS TWO WHEELS — at their
// middle, tilted as one rises and the other falls (Vehicle.ts) — looked at from low behind and low in front as it stands, then checked
// by the numbers over 3 s of driving. Needs `npm run dev`.
//   node scripts/harness/axleshot.mjs screenshots/axles forty,sierra        env: PORT=5200, SHOTS=0 (the numbers only)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const [out = 'screenshots/axles', list = 'forty'] = process.argv.slice(2)
fs.mkdirSync(out, { recursive: true })
const CHROME = process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const ANGLE = process.platform === 'win32' ? 'd3d11' : 'metal'
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--mute-audio', '--window-size=1280,720'], defaultViewport: { width: 1280, height: 720 } })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let bad = 0
for (const carId of list.split(',')) {
  const p = await b.newPage()
  const errs = []
  p.on('pageerror', (e) => errs.push(e.message))
  await p.goto(`http://localhost:${process.env.PORT || 5200}/?tier=ultra&dpr=fixed&time=0&hour=13&weather=clear&sound=0&save=0&tour=0&tips=0&car=${carId}`, { waitUntil: 'load' })
  await p.waitForFunction(() => window.__oth && window.__oth.ready && window.__oth.car.sim, { timeout: 180000, polling: 200 })
  await sleep(2500)
  // (the looks first: the car standing)
  if (process.env.SHOTS !== '0') {
    const look = (from, at) => p.evaluate(([from, at]) => {
      const o = window.__oth, c = o.car, q = c.root.quaternion, P = c.root.position
      const V = (v) => o.camera.position.clone().set(v[0], v[1], v[2]).applyQuaternion(q).add(P)
      const a = V(from), t = V(at)
      const gy = o.world.map.height(a.x, a.z) + from[1], ty = P.y - c.model.wheelPos[0][1] * 0 + at[1]
      o.view(a.x, a.z, from[1], Math.atan2(-(t.x - a.x), -(t.z - a.z)), Math.atan2(ty - gy, Math.hypot(t.x - a.x, t.z - a.z)))
    }, [from, at])
    await look([1.2, 0.3, 4.6], [0, -0.55, 1.0]); await sleep(500); await p.screenshot({ path: `${out}/${carId}_rear.png` })
    await look([-1.2, 0.3, -4.6], [0, -0.55, -1.0]); await sleep(500); await p.screenshot({ path: `${out}/${carId}_front.png` })
  }
  // the worst the axles were off their wheels over 3 s of driving (W held): the middle's height, the tilt
  await p.keyboard.down('KeyW')
  const r = await p.evaluate(async () => {
    const c = window.__oth.car, m = c.model
    if (!m.axles.front || !m.axles.rear || c.axles.length !== 2) return { none: true }
    let offY = 0, offR = 0, tilt = 0, n = 0
    const t0 = performance.now()
    while (performance.now() - t0 < 3000) {
      await new Promise((f) => requestAnimationFrame(f))
      for (const ax of c.axles) {
        const L = c.wheels[ax.k].position, R = c.wheels[ax.k + 1].position
        offY = Math.max(offY, Math.abs(ax.m.position.y - (L.y + R.y) / 2), Math.abs(ax.m.position.x - (L.x + R.x) / 2), Math.abs(ax.m.position.z - (L.z + R.z) / 2))
        const want = Math.atan2(R.y - L.y, R.x - L.x)
        offR = Math.max(offR, Math.abs(ax.m.rotation.z - want)); tilt = Math.max(tilt, Math.abs(want))
      }
      n++
    }
    const tri = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3
    return { frames: n, offY, offR, tiltDeg: (tilt * 180) / Math.PI, front: tri(m.axles.front), rear: tri(m.axles.rear) }
  })
  await p.keyboard.up('KeyW')
  const ok = !r.none && r.offY < 1e-4 && r.offR < 1e-4 && !errs.length
  if (!ok) bad++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${carId}: ${r.none ? 'NO AXLES in the model' : `axles ${r.front} + ${r.rear} triangles; over ${r.frames} frames off their wheels' middle ≤ ${r.offY.toExponential(1)} m, off their tilt ≤ ${r.offR.toExponential(1)} rad (tilted up to ${r.tiltDeg.toFixed(2)}°)`}${errs.length ? ' — errors: ' + [...new Set(errs)].join(' | ') : ''}`)
  await p.close()
}
await b.close()
console.log(bad ? `${bad} FAILED` : 'all passed')
process.exit(bad ? 1 : 0)
