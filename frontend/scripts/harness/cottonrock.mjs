// cottonrock.mjs [outDir] — THE GLADE'S COTTON NEVER THROUGH THE ROCK (2026-12-06 — the user's frame: a pale patch on grey
// rock beside the car, "shown only near the car and under the car"). The cotton (Grass.ts Cotton) is sunk where nothing
// grows; ?cottondbg=1 paints that sunk part magenta and hides the rest — so any magenta on screen is cotton come up
// through rock, a road or water. N rock spots (the valley's and the outland's, slopes ~11° … 33°, 400 m apart, a
// fixed seed), the car set down on each, the chase camera; the screen's magenta pixels counted, a picture of any.
//   node scripts/harness/cottonrock.mjs [outDir]   env: N (24), TIER (ultra), Q (more of the address), ONLY (i: print spot i)
// (needs a dev server — PORT, 5200 — ?save=0)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const OUT = process.argv[2] || 'vg/cottonrock'
fs.mkdirSync(OUT, { recursive: true })
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 900000, args: ['--use-angle=d3d11', '--mute-audio', '--window-size=1280,720'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
await p.goto(`http://localhost:${process.env.PORT || 5200}/?tier=${process.env.TIER || 'ultra'}&hour=12&weather=cloudy&save=0&sound=0&tips=0&tour=0&solorace=0&cottondbg=1${process.env.Q || ''}`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready, { timeout: 300000, polling: 500 })
await sleep(3000)
const sites = await p.evaluate((N) => {
  const o = window.__oth, m = o.map, c = o.car.pos, mk = [0, 0, 0, 0], out = []
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let t = 0; t < 400000 && out.length < N; t++) {
    const x = c.x + (rnd() - 0.5) * 7000, z = c.z + (rnd() - 0.5) * 7000
    const rock = m.inBox(x, z) ? m.maskAt(x, z, mk)[0] : m.outlandMaskAt(x, z, mk)[0]
    if (rock < 0.6 || m.waterAt(x, z) !== null) continue
    const s = Math.hypot(m.height(x + 2, z) - m.height(x - 2, z), m.height(x, z + 2) - m.height(x, z - 2)) / 4
    const want = 0.2 + (out.length % 4) * 0.15   // slopes ~11°, 19°, 27°, 33°
    if (Math.abs(s - want) > 0.05) continue
    if (out.some((q) => Math.hypot(q.x - x, q.z - z) < 400)) continue
    const gx = m.height(x + 1, z) - m.height(x - 1, z), gz = m.height(x, z + 1) - m.height(x, z - 1)
    out.push({ x, z, h: Math.atan2(gx, gz) + Math.PI, slope: Math.round(Math.atan(s) * 57.3), box: m.inBox(x, z) })
  }
  return out
}, Number(process.env.N || 24))
const count = (b64) => p.evaluate(async (b64) => {
  const im = new Image(); im.src = 'data:image/png;base64,' + b64; await im.decode()
  const cv = document.createElement('canvas'); cv.width = im.width; cv.height = im.height
  const g = cv.getContext('2d'); g.drawImage(im, 0, 0)
  const d = g.getImageData(0, 0, cv.width, cv.height).data
  let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 200 && d[i + 1] < 60 && d[i + 2] > 200) n++
  return n
}, b64)
let total = 0
if (process.env.ONLY) { console.log(JSON.stringify(sites[+process.env.ONLY])); await b.close(); process.exit(0) }
for (const [i, s] of sites.entries()) {
  await p.evaluate((s) => window.__oth.car.placeAt(s.x, s.z, s.h + (s.slope > 25 ? 0.9 : 0)), s)
  await sleep(5000)
  const b64 = await p.screenshot({ encoding: 'base64' })
  const n = await count(b64)
  total += n
  if (n > 0) fs.writeFileSync(`${OUT}/sweep_${i}.png`, Buffer.from(b64, 'base64'))
  console.log(`${String(i).padStart(2)} ${s.box ? 'valley ' : 'outland'} (${Math.round(s.x)}, ${Math.round(s.z)}) ${s.slope}°: ${n} magenta px`)
}
console.log(total === 0 ? 'PASS  no cotton through the rock' : `FAIL  the cotton through the rock: ${total} px`)
await b.close()
process.exit(total === 0 ? 0 : 1)
