// DEPTH TIES BY STEPPING (2026-12-07 — the user: from the Kestrel's cockpit the buildings by the strip "vibrating"): the
// camera held still where the pilot's eye is, then stepped STEP (2 mm) along its view eight times — nothing on screen
// moves by a visible amount, but each depth rounds anew, so two faces the depth buffer can't tell apart flip. Per near
// plane (NEARS — the game's seated 0.15, the old 0.05, the chase camera's 0.3): the share of pixels that change > 24
// levels between steps, and a map of them in red over the frame.
//   node scripts/harness/zstep.mjs   env: OUT, NEARS ("0.05,0.15,0.3"), STEP (0.002), VIEWS (see below)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const OUT = process.env.OUT || 'C:/Users/johnr/AppData/Local/Temp/claude/s/444566117958/scratchpad/zstep'
const NEARS = (process.env.NEARS || '0.05,0.15,0.3').split(',').map(Number), STEP = Number(process.env.STEP || 0.002)
fs.mkdirSync(OUT, { recursive: true })
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 900000, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
p.on('pageerror', (e) => console.log('pageerror', e.message))
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
await p.goto('http://localhost:5200/?at=plane&hour=12&weather=clear&time=0&sound=0&hud=0&tour=0&tips=0&save=0', { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready && window.__oth.plane?.ready, { timeout: 600000, polling: 500 })
await wait(4000); console.log('loaded')
// (the views: from the parked plane's cockpit height toward the hangar and the warden's ruins, and toward the yard)
const views = await p.evaluate(() => {
  const pl = window.__oth.plane.root.position
  // (10 m out of the parked plane toward the target — its cabin out of the view, the eye at a seat's height)
  const at = (tx, tz) => { const d = Math.hypot(tx - pl.x, tz - pl.z), x = pl.x + (tx - pl.x) / d * 10, z = pl.z + (tz - pl.z) / d * 10; return { x, z, up: 1.6, yaw: Math.atan2(-(tx - x), -(tz - z)), pitch: -0.02 } }
  return { ruins: at(5233, -1645), hangar: at(5250, -1652) }
})
const an = await b.newPage()
await an.setContent('<canvas id=c></canvas>')
const analyze = (shots) => an.evaluate(async (shots) => {
  const imgs = await Promise.all(shots.map((s) => new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.src = 'data:image/png;base64,' + s })))
  const W = imgs[0].width, H = imgs[0].height, c = document.getElementById('c'); c.width = W; c.height = H
  const x = c.getContext('2d', { willReadFrequently: true })
  const px = imgs.map((im) => { x.drawImage(im, 0, 0); return x.getImageData(0, 0, W, H).data })
  const out = x.createImageData(W, H), o = out.data, L = (d, i) => 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2]
  let n = 0
  for (let i = 0; i < W * H * 4; i += 4) {
    let j = 0
    for (let k = 1; k < px.length; k++) j = Math.max(j, Math.abs(L(px[k], i) - L(px[k - 1], i)))
    const g = L(px[0], i) * 0.6
    o[i] = g; o[i + 1] = g; o[i + 2] = g; o[i + 3] = 255
    if (j > 24) { n++; o[i] = 255; o[i + 1] = 20; o[i + 2] = 20 }
  }
  x.putImageData(out, 0, 0)
  return { share: n / (W * H), png: c.toDataURL('image/png').split(',')[1] }
}, shots)
for (const [name, v] of Object.entries(views)) for (const near of NEARS) {
  await p.bringToFront()
  await p.evaluate((n) => { window.__oth.nearHeld = n }, near)
  const fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw)
  const shots = []
  for (let k = 0; k < 8; k++) {
    await p.evaluate((v, d) => { window.__oth.view(v.x + d.x, v.z + d.z, v.up, v.yaw, v.pitch) }, v, { x: fx * STEP * k, z: fz * STEP * k })
    if (k === 0) await wait(2500)
    await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
    shots.push(await p.screenshot({ encoding: 'base64' }))
  }
  console.log('shot', name, near); const r = await analyze(shots)
  fs.writeFileSync(`${OUT}/${name}_${near}.png`, Buffer.from(r.png, 'base64'))
  console.log(name.padEnd(8), `near ${near}`.padEnd(10), 'pixels flipping:', (r.share * 100).toFixed(3) + ' %')
}
await b.close()
