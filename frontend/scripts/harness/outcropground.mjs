// THE OUTCROPS' THREE GROUNDS AGREE (2026-12-08 — ocrop.ts): round the car set on outland outcrops, every 0.7 m over
// 40 m: the PHYSICS' ground (a ray down onto the terrain's heightfields), the ground as DRAWN (MapData.drawnHeight —
// the 2 m triangles the terrain draws, their corners the same function the shader runs) and the game's height().
// The last spot is the VALLEY's (its outcrops baked in its 2 m grid): the baseline — the drawn triangles and the
// physics' split their cells along different diagonals. PASS: the outland's no worse than it.
//   node scripts/harness/outcropground.mjs   env: SPOTS ("x,z;…")
import puppeteer from 'puppeteer-core'
const LIM = Number(process.env.LIM || 0.25)
const SPOTS = (process.env.SPOTS || '4562,-1832;2317,-5711;5793,-5847').split(';').map((s) => s.split(',').map(Number))
const b = await puppeteer.launch({ executablePath: process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', protocolTimeout: 900000, args: [`--use-angle=${process.platform === 'win32' ? 'd3d11' : 'metal'}`, '--ignore-gpu-blocklist', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
p.on('pageerror', (e) => console.log('pageerror', e.message))
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
await p.goto(`http://localhost:${process.env.PORT || 5200}/?hour=14&weather=clear&time=0&sound=0&tour=0&tips=0&save=0`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready && window.__oth.car?.sim, { timeout: 600000, polling: 500 })
await wait(3000)
// (the valley's own outcrops — mapPrep.rockOutcrops, baked into its 2 m grid — the baseline: a spot with its mask's rock)
const vs = await p.evaluate(() => { const m = window.__oth.world.map, mk = [0, 0, 0, 0]; for (let r = 300; r < 1800; r += 37) for (let a = 0; a < 6.28; a += 0.21) { const x = Math.cos(a) * r, z = Math.sin(a) * r; m.placeMask(x, z, mk); if (mk[0] > 0.85 && mk[2] < 0.1 && m.waterAt(x, z) === null) return [Math.round(x), Math.round(z)] } return null })
if (vs) SPOTS.push(vs)
let fail = 0
const rows = []
for (const [x, z] of SPOTS) {
  await p.evaluate((x, z) => window.__oth.car.placeAt(x, z, 0), x, z)
  await wait(3000)
  const r = await p.evaluate((x, z) => {
    const o = window.__oth, m = o.world.map, ph = o.physics, R = ph.R, w = ph.pw.world
    const ray = new R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 })
    let n = 0, out = 0, dPD = 0, dHD = 0, sPD = 0, w0 = 0
    for (let dz = -20; dz <= 20; dz += 0.7) for (let dx = -20; dx <= 20; dx += 0.7) {
      const px = x + dx, pz = z + dz, h = m.height(px, pz), dh = m.drawnHeight(px, pz)
      ray.origin.x = px; ray.origin.y = h + 8; ray.origin.z = pz
      const hit = w.castRay(ray, 20, true, undefined, undefined, undefined, undefined, (c) => c.shape.type === R.ShapeType.HeightField)
      if (!hit) { out++; continue }
      const py = h + 8 - hit.timeOfImpact
      n++; dPD = Math.max(dPD, Math.abs(py - dh)); sPD += Math.abs(py - dh); dHD = Math.max(dHD, Math.abs(h - dh))
      if (m.far.blue(px, pz) > 0.3) w0++
    }
    return { n, out, onRock: w0, maxPhysVsDrawn: +dPD.toFixed(3), meanPhysVsDrawn: +(sPD / Math.max(1, n)).toFixed(3), maxHeightVsDrawn: +dHD.toFixed(3) }
  }, x, z)
  rows.push([x, z, r])
}
const base = vs ? rows.pop()[2] : { maxPhysVsDrawn: LIM, maxHeightVsDrawn: LIM }
console.log('valley baseline', JSON.stringify(base))
for (const [x, z, r] of rows) {
  const ok = r.n > 0 && r.maxPhysVsDrawn <= base.maxPhysVsDrawn + 0.03 && r.maxHeightVsDrawn <= base.maxHeightVsDrawn + 0.03
  if (!ok) fail++
  console.log(`${x},${z}`, JSON.stringify(r), ok ? 'ok' : 'FAIL')
}
console.log(fail ? `FAIL ${fail}` : 'ALL PASS')
await b.close()
