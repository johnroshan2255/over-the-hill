// THE FAR FIELD AS GRASS — its A/B from a hill and from the plane (docs/NEXT_farground.md).
//   node scripts/harness/farshots.mjs <outdir>     env: PORT (5200), TIER (ultra), HOUR (16.6), Q (more query, both),
//   QOFF / QON (one arm's only — e.g. QON=hz=0.6), HIDEOFF / HIDEON (parts not drawn in that arm — e.g. HIDEON=grass),
//   ONLY=name,…, W / H (960 × 540 each)
// Each view is shot twice — ?farcan=0 then the far field — the camera aimed off the sun (behind you / ahead / across),
// and the pair put side by side (left: without, right: with) as <outdir>/<name>.png. Prints the mean change per view.
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
import path from 'node:path'

const outDir = process.argv[2] || 'farshots'
fs.mkdirSync(outDir, { recursive: true })
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const W = Number(process.env.W || 960), H = Number(process.env.H || 540)
const PORT = process.env.PORT || 5200, TIER = process.env.TIER || 'ultra', HOUR = Number(process.env.HOUR || 16.6)

// (x, z: where; h: metres above the ground; sun: 'behind' | 'ahead' | 'side'; pitch: rad, down < 0)
const SPOTS = { fork: [-385, -171], eagle: [760, -580], heron: [-1190, 1330], lookout: [-1180, -645] }
const VIEWS = [
  { name: 'ground-fork-behind', at: 'fork', h: 3, sun: 'behind', pitch: -0.08 },
  { name: 'ground-fork-side', at: 'fork', h: 3, sun: 'side', pitch: -0.08 },
  { name: 'low-fork-side', at: 'fork', h: 12, sun: 'side', pitch: -0.12 },
  { name: 'hill-fork-behind', at: 'fork', h: 40, sun: 'behind', pitch: -0.22 },
  { name: 'hill-fork-ahead', at: 'fork', h: 40, sun: 'ahead', pitch: -0.22 },
  { name: 'hill-eagle-side', at: 'eagle', h: 40, sun: 'side', pitch: -0.2 },
  { name: 'hill-heron-behind', at: 'heron', h: 40, sun: 'behind', pitch: -0.2 },
  { name: 'plane100-fork-side', at: 'fork', h: 100, sun: 'side', pitch: -0.5 },
  { name: 'up50-fork-down', at: 'fork', h: 50, sun: 'side', pitch: -1.0 },
  { name: 'up70-fork-down', at: 'fork', h: 70, sun: 'side', pitch: -1.0 },
  { name: 'up90-fork-down', at: 'fork', h: 90, sun: 'side', pitch: -1.0 },
  { name: 'plane150-fork-behind', at: 'fork', h: 150, sun: 'behind', pitch: -0.45 },
  { name: 'plane150-fork-down', at: 'fork', h: 150, sun: 'side', pitch: -1.2 },
  // (down into the cloud deck from over it — Cloud.ts: it stays once formed; at ~70 m over the land you're in it)
  { name: 'cloud-in-fork-ahead', at: 'fork', h: 72, sun: 'side', pitch: -0.08 },
  { name: 'cloud-top-fork-ahead', at: 'fork', h: 115, sun: 'side', pitch: -0.08 },
  { name: 'cloud-mid-fork-ahead', at: 'fork', h: 95, sun: 'side', pitch: -0.08 },
  // (the cloud layer round the plane — Cloud.ts: ~70 m under you to ~40 m over)
  { name: 'layer150-fork-ahead', at: 'fork', h: 150, sun: 'side', pitch: -0.1 },
  { name: 'layer150-fork-up', at: 'fork', h: 150, sun: 'behind', pitch: 0.12 },
  { name: 'layer250-heron-down', at: 'heron', h: 250, sun: 'side', pitch: -0.5 },
  { name: 'layer400-lookout-ahead', at: 'lookout', h: 400, sun: 'side', pitch: -0.18 },
  { name: 'plane400-lookout-behind', at: 'lookout', h: 400, sun: 'behind', pitch: -0.6 },
  { name: 'plane400-heron-ahead', at: 'heron', h: 400, sun: 'ahead', pitch: -0.55 },
  { name: 'plane1000-eagle-side', at: 'eagle', h: 1000, sun: 'side', pitch: -0.7 },
].filter((v) => !process.env.ONLY || process.env.ONLY.split(',').includes(v.name))

const browser = await puppeteer.launch({
  executablePath: CHROME, headless: 'new',
  args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', `--window-size=${W},${H}`, '--mute-audio'],
  defaultViewport: { width: W, height: H, deviceScaleFactor: 1 },
})
const page = await browser.newPage()
page.on('pageerror', (e) => console.log('[pageerror]', e.message))
page.on('console', (m) => { const t = m.text(); if (/error|warn|GL_|WebGL|wgsl|shader/i.test(t)) console.log('[console]', t.slice(0, 2000)) })

const shots = { off: {}, on: {} }
for (const arm of ['off', 'on']) {
  const url = `http://localhost:${PORT}/?tier=${TIER}&hour=${HOUR}&drive=0&dpr=fixed&time=0${arm === 'off' && process.env.OFFBASE !== '0' ? '&farcan=0' : ''}${process.env[arm === 'off' ? 'QOFF' : 'QON'] ? `&${process.env[arm === 'off' ? 'QOFF' : 'QON']}` : ''}${process.env.Q ? `&${process.env.Q}` : ''}`
  await page.goto(url, { waitUntil: 'load' })
  await page.waitForFunction(() => window.__oth && window.__oth.ready, { timeout: 120_000, polling: 200 })
  await page.waitForFunction(() => window.__oth.outlandPlaced !== false, { timeout: 300_000, polling: 200 })
  // (HIDEON=grass+…: those parts not drawn in the second arm — what the picture loses without them)
  const hide = arm === 'on' ? process.env.HIDEON : arm === 'off' ? process.env.HIDEOFF : ''
  if (hide) await page.evaluate((h) => { const parts = window.__oth.parts(); for (const k of h.split('+')) if (parts[k]) parts[k].visible = false }, hide)
  for (const v of VIEWS) {
    await page.evaluate((v, spot, hour) => {
      const o = window.__oth
      o.setHour(hour)
      const [sx, , sz] = o.sunDir()
      // (yaw 0 looks north, −z: a look along (dx, dz) is atan2(−dx, −dz))
      const look = v.sun === 'behind' ? [-sx, -sz] : v.sun === 'ahead' ? [sx, sz] : [-sz, sx]
      o.view(spot[0], spot[1], v.h, Math.atan2(-look[0], -look[1]), v.pitch)
      // (the cloud layer at the new height at once — Cloud.ts eases it over 12 s)
      if (o.cloud) o.cloud.ref = NaN
    }, v, SPOTS[v.at], HOUR)
    await new Promise((r) => setTimeout(r, v.h > 100 ? 5000 : 3000))
    shots[arm][v.name] = await page.screenshot({ encoding: 'base64' })
  }
}

// side by side, and the mean change (the canvas compares them)
for (const v of VIEWS) {
  const a = shots.off[v.name], b = shots.on[v.name]
  await page.setContent(`<body style="margin:0;background:#000;display:flex"><img id=a src="data:image/png;base64,${a}" width=${W}><img id=b src="data:image/png;base64,${b}" width=${W}></body>`)
  await page.setViewport({ width: W * 2, height: H })
  const d = await page.evaluate(async () => {
    const im = [...document.images]
    await Promise.all(im.map((i) => i.decode()))
    const c = document.createElement('canvas'); c.width = im[0].naturalWidth; c.height = im[0].naturalHeight
    const x = c.getContext('2d')
    const px = (i) => { x.drawImage(i, 0, 0); return x.getImageData(0, 0, c.width, c.height).data }
    const A = px(im[0]), B = px(im[1])
    let s = 0, sl = 0, n = 0
    // (the meadows' green : gold share — a pixel GOLD when red leads green and it's saturated, GREEN when green leads)
    const share = (P) => { let gold = 0, green = 0
      for (let k = 0; k < P.length; k += 4) { const r = P[k], g = P[k + 1], b = P[k + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b)
        if (mx - mn < 18) continue
        if (r > g * 1.04 && r > b + 30) gold++; else if (g > r * 1.03 && g > b) green++ }
      return gold / Math.max(1, gold + green) }
    const goldA = share(A), goldB = share(B)
    for (let k = 0; k < A.length; k += 4) {
      const la = 0.2126 * A[k] + 0.7152 * A[k + 1] + 0.0722 * A[k + 2], lb = 0.2126 * B[k] + 0.7152 * B[k + 1] + 0.0722 * B[k + 2]
      s += Math.abs(la - lb); sl += lb - la; n++
    }
    return { meanAbs: s / n, meanSigned: sl / n, goldA, goldB }
  })
  await page.screenshot({ path: path.join(outDir, `${v.name}.png`) })
  await page.setViewport({ width: W, height: H })
  console.log(`${v.name.padEnd(26)} |Δ| ${d.meanAbs.toFixed(2)}  Δ ${d.meanSigned >= 0 ? '+' : ''}${d.meanSigned.toFixed(2)} (of 255)  gold share ${(d.goldA * 100).toFixed(0)} % → ${(d.goldB * 100).toFixed(0)} %`)
}
await browser.close()
