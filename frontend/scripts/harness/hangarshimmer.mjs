// THE HANGAR'S WALL AS THE VIEW MOVES (2026-12-07 — the user: the building by the plane "vibrating"): Stillwater Field's
// hangar from ~30 m down the track, the view turned a hair (lookBy ±DX) between eight frames; per pixel the largest step
// between neighbouring frames — a board wall whose gaps are under a pixel sparkles. Prints the share of pixels in the
// middle of the wall that jump > 24 levels, and writes the frames and the jump map.
//   node scripts/harness/hangarshimmer.mjs   env: OUT, TAG, DX (0.4), PORT (5200), Q (extra URL switches)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const OUT = process.env.OUT || `${(await import('node:os')).tmpdir()}/hangar`
const TAG = process.env.TAG || 'a', DX = Number(process.env.DX || 0.4)
fs.mkdirSync(OUT, { recursive: true })
const WIN = process.platform === 'win32'
const b = await puppeteer.launch({ executablePath: WIN ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', protocolTimeout: 900000, args: [`--use-angle=${WIN ? 'd3d11' : 'metal'}`, '--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
p.on('pageerror', (e) => console.log('pageerror', e.message))
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
await p.goto(`http://localhost:${process.env.PORT || 5200}/?at=plane&hour=12&weather=clear&time=0&sound=0&hud=0&tour=0&tips=0&save=0&freeze=1&deck=0&adaptive=0${process.env.Q || ''}`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready && window.__oth.plane?.ready, { timeout: 600000, polling: 500 })
await wait(4000)
// (the track by the hangar — groundtone.mjs's road — and 50 m back along it, looking at the hangar)
const x0 = 5246.73, z0 = -1646.98, dir = 5.1049
await p.evaluate((x, z, yaw) => window.__oth.view(x, z, 2.2, yaw, -0.12), x0 - Math.sin(dir) * 8, z0 - Math.cos(dir) * 8, dir + Math.PI)
await wait(3000)
const shots = []
for (let k = 0; k < 8; k++) {
  await p.evaluate((d) => window.__oth.lookBy(d, 0), k % 2 ? -DX : DX)
  await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  shots.push(await p.screenshot({ encoding: 'base64' }))
}
fs.writeFileSync(`${OUT}/${TAG}_frame.png`, Buffer.from(shots[0], 'base64'))
const an = await b.newPage()
await an.setContent('<canvas id=c></canvas>')
const r = await an.evaluate(async (shots) => {
  const imgs = await Promise.all(shots.map((s) => new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.src = 'data:image/png;base64,' + s })))
  const W = imgs[0].width, H = imgs[0].height, c = document.getElementById('c'); c.width = W; c.height = H
  const x = c.getContext('2d', { willReadFrequently: true })
  const px = imgs.map((im) => { x.drawImage(im, 0, 0); return x.getImageData(0, 0, W, H).data })
  const out = x.createImageData(W, H), o = out.data
  const L = (d, i) => 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2]
  let n = 0, tot = 0
  for (let y = 0; y < H; y++) for (let X = 0; X < W; X++) {
    const i = (y * W + X) * 4
    let j = 0
    for (let k = 1; k < px.length; k++) j = Math.max(j, Math.abs(L(px[k], i) - L(px[k - 1], i)))
    const v = Math.min(255, j * 4); o[i] = v; o[i + 1] = v; o[i + 2] = v; o[i + 3] = 255
    // (the wall's middle: the box the hangar fills in the frame from 50 m)
    if (X > 600 && X < 940 && y > 190 && y < 300) { tot++; if (j > 24) n++ }
  }
  x.putImageData(out, 0, 0)
  return { share: n / tot, png: c.toDataURL('image/png').split(',')[1] }
}, shots)
fs.writeFileSync(`${OUT}/${TAG}_jump.png`, Buffer.from(r.png, 'base64'))
console.log(TAG, 'wall pixels jumping > 24 levels:', (r.share * 100).toFixed(2) + ' %')
await b.close()
