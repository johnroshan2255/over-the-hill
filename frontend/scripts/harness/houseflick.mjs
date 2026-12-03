// houseflick.mjs — NOTHING IN ONE PLANE (docs/ZFIGHT.md): the places' houses, each from two sides, the camera nudged
// 1.5 cm a frame (a still camera never shows a z-fight: it resolves the same way every frame) with the grass, trees,
// bushes and water hidden — each view's shot and its FLICKER MAP (red: pixels that changed). Edges always flicker a
// little; a z-fight is speckle across a face. Judge by eye, old against new.
//   node scripts/harness/houseflick.mjs <outdir> ["&extra=params"]   env: PORT (5200), D (the camera's distance, m),
//   N (houses), NEAR (the camera's near plane — 0.05 is first person's)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const out = process.argv[2], q = process.argv[3] ?? ''
fs.mkdirSync(out, { recursive: true })
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 900000, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message))
await p.goto(`http://localhost:${process.env.PORT || 5200}/?hour=14&sound=0&tour=0&tips=0&save=0&tier=ultra&hud=0${q}`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready, { timeout: 600000, polling: 500 })
await p.waitForFunction(() => window.__oth.world.landmarks.buildings, { timeout: 120000, polling: 500 })
const views = await p.evaluate((n) => {
  const L = window.__oth.world.landmarks, cam = window.__oth.camera.position, out = []
  for (const [li, g] of L.buildings) {
    let r = 0; for (const m of g.children[0].children) r = Math.max(r, m.geometry.boundingSphere?.radius ?? 0)
    const c = g.userData.c; out.push({ li, x: c.x, y: c.y, z: c.z, r, d: Math.hypot(c.x - cam.x, c.z - cam.z) })
  }
  return out.filter((v) => v.r > 3 && v.r < 25).sort((a, b) => a.d - b.d).slice(0, n)
}, Number(process.env.N || 8))
const shots = []
if (process.env.NEAR) await p.evaluate((n) => { const k = () => { const c = window.__oth.camera; if (c.near !== n) { c.near = n; c.updateProjectionMatrix() } requestAnimationFrame(k) }; k() }, Number(process.env.NEAR))
for (const v of views) for (const side of [0.6, 0.6 + Math.PI]) {
  const D = Number(process.env.D) || Math.max(12, v.r * 1.5), x = v.x + Math.sin(side) * D, z = v.z + Math.cos(side) * D
  // (yaw: the camera looks along −z at 0 — face the building)
  const yaw = Math.atan2(x - v.x, z - v.z)
  await p.evaluate((x, z, yaw) => window.__oth.view(x, z, Number(new URL(location.href).searchParams.get("camh") || 5), yaw, -0.12), x, z, yaw)
  await p.evaluate(() => { const P = window.__oth.parts(); for (const k of ['grass', 'trees', 'bushes', 'water', 'falls']) if (P[k]) P[k].visible = false })
  await new Promise((r) => setTimeout(r, 2500))
  await p.evaluate(() => { const P = window.__oth.parts(); for (const k of ['grass', 'trees', 'bushes', 'water', 'falls']) if (P[k]) P[k].visible = false })
  const c = await p.target().createCDPSession(), frames = []
  for (let i = 0; i < 8; i++) { await p.evaluate((x, z, yaw, i) => window.__oth.view(x + 0.015 * Math.sin(i * 2.4), z + 0.015 * Math.cos(i * 1.7), Number(new URL(location.href).searchParams.get('camh') || 5) + 0.01 * Math.sin(i * 3.1), yaw, -0.12), x, z, yaw, i); await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); const { data } = await c.send('Page.captureScreenshot', { format: 'png' }); frames.push(Buffer.from(data, 'base64')) }
  await c.detach()
  const name = `li${v.li}_${side > 1 ? 'b' : 'a'}`
  fs.writeFileSync(`${out}/${name}.png`, frames[0])
  const dp = await b.newPage()
  const res = await dp.evaluate(async (urls) => {
    const img = async (u) => { const i = new Image(); i.src = u; await i.decode(); const c = new OffscreenCanvas(i.width, i.height), x = c.getContext('2d'); x.drawImage(i, 0, 0); return x.getImageData(0, 0, i.width, i.height) }
    const F = []; for (const u of urls) F.push(await img(u))
    const W = F[0].width, H = F[0].height, hit = new Uint16Array(W * H)
    for (let k = 1; k < F.length; k++) { const a = F[k - 1].data, b = F[k].data; for (let i = 0; i < W * H; i++) { const d = Math.max(Math.abs(a[i * 4] - b[i * 4]), Math.abs(a[i * 4 + 1] - b[i * 4 + 1]), Math.abs(a[i * 4 + 2] - b[i * 4 + 2])); if (d > 40) hit[i]++ } }
    let twice = 0; for (const h of hit) if (h >= 2) twice++
    const c = new OffscreenCanvas(W, H), x = c.getContext('2d'), o = x.createImageData(W, H), L = F[F.length - 1].data
    for (let i = 0; i < W * H; i++) { const r = hit[i] >= 2; o.data[i * 4] = r ? 255 : L[i * 4] * 0.45; o.data[i * 4 + 1] = r ? 0 : L[i * 4 + 1] * 0.45; o.data[i * 4 + 2] = r ? 0 : L[i * 4 + 2] * 0.45; o.data[i * 4 + 3] = 255 }
    x.putImageData(o, 0, 0); const bl = await c.convertToBlob({ type: 'image/png' }); const buf = new Uint8Array(await bl.arrayBuffer()); let bin = ''; for (const v of buf) bin += String.fromCharCode(v)
    return { twice, map: btoa(bin) }
  }, frames.map((f) => 'data:image/png;base64,' + f.toString('base64')))
  await dp.close()
  fs.writeFileSync(`${out}/${name}_flicker.png`, Buffer.from(res.map, 'base64'))
  shots.push([name, res.twice]); console.log(name, 'r', v.r.toFixed(1), 'flickering px', res.twice)
}
console.log('total', shots.reduce((a, s) => a + s[1], 0), 'errors', errs.length, errs[0] ?? '')
await b.close()
