// zmap.mjs — DEPTH TIES ACROSS THE MAP (2026-12-08 — the user: "lots of z-fighting … near the plane, the houses and
// buildings by it, even the trees"): eight views (Stillwater Field's hangar from the cockpit, the chase camera, 150 m and
// 400 m up; the ruined town from its street and from 150 m; a forest from 150 m and the ground) — at each the camera
// stepped STEP (2 mm) along its view eight times: nothing moves by a pixel, but each depth rounds anew, so two faces the
// depth buffer can't tell apart flip. The share of pixels that change > 24 levels, and a map of them in red over the
// frame (TAG_view_near.png; TAG_view_frame.png the first shot). What it counts besides ties: a thin, high-contrast edge
// stepped across a pixel's sample points (the hangar's battens, a house's outline) — tell them apart by A/B:
// Q="&revz=0" (the standard depth) against the default (reversed-Z — gfx/depth.ts). The time and wind frozen, no cloud
// deck, the resolution fixed (the adaptive resolution moving between shots reads as everything flipping).
//   node scripts/harness/zmap.mjs        env: PORT (5200), OUT, TAG (base), Q (extra URL switches), STEP (0.002),
//                                             NEARS ("game,3": each view's game near plane, and 3 m), ONLY (view names)
//   Needs `npm run dev`. 2026-12-08, WebGPU, uncapped (flipping %, standard → reversed): strip-air400 0.025 → 0.005,
//   town-air150 0.208 → 0.086, forest-air150 0.053 → 0.033 — the impostor crowns that flipped whole; the rest edges.
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
import os from 'node:os'
const OUT = process.env.OUT || `${os.tmpdir()}/zmap`
fs.mkdirSync(OUT, { recursive: true })
const Q = process.env.Q || ''
const TAG = process.env.TAG || 'base'
const STEP = Number(process.env.STEP ?? 0.002)
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null
const WIN = process.platform === 'win32'
const b = await puppeteer.launch({ executablePath: WIN ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', protocolTimeout: 900000, args: [`--use-angle=${WIN ? 'd3d11' : 'metal'}`, '--ignore-gpu-blocklist', '--enable-unsafe-webgpu', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
p.on('pageerror', (e) => console.log('pageerror', e.message))
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
await p.goto(`http://localhost:${process.env.PORT || 5200}/?at=plane&hour=12&weather=clear&time=0&sound=0&hud=0&tour=0&tips=0&save=0&freeze=1&deck=0&adaptive=0${Q}`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready && window.__oth.plane?.ready, { timeout: 600000, polling: 500 })
await wait(5000)
console.log('device', await p.evaluate(() => ({ backend: window.__oth.renderer.backend, depth: window.__othDepth })))
const views = await p.evaluate(() => {
  const m = window.__oth.world.map, pl = window.__oth.plane.root.position
  const look = (name, tx, tz, back, up, ang, near) => {
    const x = tx + Math.cos(ang) * back, z = tz + Math.sin(ang) * back, g = m.height(x, z), ty = m.height(tx, tz) + 3
    const yaw = Math.atan2(-(tx - x), -(tz - z)), pitch = -Math.atan2(g + up - ty, back)
    return { name, x, z, up, yaw, pitch, near }
  }
  const at10 = (name, tx, tz, near) => { const d = Math.hypot(tx - pl.x, tz - pl.z), x = pl.x + (tx - pl.x) / d * 10, z = pl.z + (tz - pl.z) / d * 10; return { name, x, z, up: 1.6, yaw: Math.atan2(-(tx - x), -(tz - z)), pitch: -0.02, near } }
  return [
    at10('strip-cockpit', 5250, -1652, 0.15),
    look('strip-chase', 5250, -1652, 40, 6, 2.6, 0.3),
    look('strip-air150', 5250, -1652, 300, 150, 2.6, 0.3),
    look('strip-air400', 5250, -1652, 700, 400, 2.6, 0.3),
    look('town-street', 3075, -3111, 60, 2, -2.36, 0.3),
    look('town-air150', 3075, -3111, 300, 150, -2.36, 0.3),
    look('forest-air150', 260, 640, 300, 150, 0.6, 0.3),
    look('forest-ground', 260, 640, 60, 2, 0.6, 0.3),
  ]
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
const NEARS = (process.env.NEARS || 'game,3').split(',')
for (const v of views.filter((v) => !ONLY || ONLY.includes(v.name))) for (const nk of NEARS) {
  const near = nk === 'game' ? v.near : Number(nk)
  await p.bringToFront()
  await p.evaluate((n) => { window.__oth.nearHeld = n }, near)
  const fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw)
  const shots = []
  for (let k = 0; k < 8; k++) {
    await p.evaluate((v, d) => { window.__oth.view(v.x + d.x, v.z + d.z, v.up, v.yaw, v.pitch) }, v, { x: fx * STEP * k, z: fz * STEP * k })
    if (k === 0) await wait(3000)
    await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
    shots.push(await p.screenshot({ encoding: 'base64' }))
  }
  if (nk === 'game') fs.writeFileSync(`${OUT}/${TAG}_${v.name}_frame.png`, Buffer.from(shots[0], 'base64'))
  const r = await analyze(shots)
  fs.writeFileSync(`${OUT}/${TAG}_${v.name}_${near}.png`, Buffer.from(r.png, 'base64'))
  console.log(TAG.padEnd(8), v.name.padEnd(15), `near ${near}`.padEnd(10), 'flipping:', (r.share * 100).toFixed(3) + ' %')
}
await b.close()
