// THE FAR FIELD'S CALIBRATION (docs/NEXT_farground.md): how the BLADES look against the bare ground under them, by
// distance — the same still view with the grass drawn and hidden; per band of screen rows, the mean colour of the pixels
// the blades changed, on ÷ off (linear-ish sRGB means). The far ground should look as the blades do at the edge.
//   node scripts/harness/fargrasscal.mjs      env: PORT (5200), TIER (ultra), HOUR (12), SPOTS "x,z,yaw;…" (the spawn)
import puppeteer from 'puppeteer-core'

const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const W = 1280, H = 720, PORT = process.env.PORT || 5200, TIER = process.env.TIER || 'ultra', HOUR = Number(process.env.HOUR || 12)
const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', `--window-size=${W},${H}`, '--mute-audio'], defaultViewport: { width: W, height: H } })
const page = await browser.newPage()
page.on('pageerror', (e) => console.log('[pageerror]', e.message))
await page.goto(`http://localhost:${PORT}/?tier=${TIER}&hour=${HOUR}&drive=0&dpr=fixed&time=0${process.env.Q ? `&${process.env.Q}` : ''}`, { waitUntil: 'load' })
await page.waitForFunction(() => window.__oth && window.__oth.ready, { timeout: 120_000, polling: 200 })
await page.waitForFunction(() => window.__oth.outlandPlaced !== false, { timeout: 300_000, polling: 200 })

const spots = process.env.SPOTS ? process.env.SPOTS.split(';').map((s) => s.split(',').map(Number)) : null
const list = spots ?? await page.evaluate(() => { const s = window.__oth.map.meta.spawn; return [[s.x, s.z, 0], [s.x, s.z, Math.PI / 2], [s.x, s.z, Math.PI], [s.x, s.z, -Math.PI / 2]] })
const shot = async () => page.evaluate(async () => {
  await new Promise((r) => setTimeout(r, 2500))
  const c = document.querySelector('canvas'), o = document.createElement('canvas'); o.width = c.width; o.height = c.height
  await new Promise((r) => requestAnimationFrame(() => { o.getContext('2d').drawImage(c, 0, 0); r() }))
  return [...o.getContext('2d').getImageData(0, 0, o.width, o.height).data]
})
const tot = { on: [0, 0, 0], off: [0, 0, 0], n: 0 }
for (const [x, z, yaw] of list) {
  await page.evaluate((x, z, yaw, h) => { const o = window.__oth; o.setHour(h); o.view(x, z, 1.7, yaw, -0.06); o.parts().grass.visible = true }, x, z, yaw, HOUR)
  const on = await shot()
  await page.evaluate(() => { window.__oth.parts().grass.visible = false })
  const off = await shot()
  await page.evaluate(() => { window.__oth.parts().grass.visible = true })
  const w = Math.round(Math.sqrt(on.length / 4 * (W / H))), h = on.length / 4 / w
  console.log(`spot ${x.toFixed(0)}, ${z.toFixed(0)} yaw ${yaw.toFixed(2)} (${w}×${h})`)
  const bands = 8
  for (let b = 0; b < bands; b++) {
    const r0 = Math.floor(h * (0.42 + 0.58 * b / bands)), r1 = Math.floor(h * (0.42 + 0.58 * (b + 1) / bands))
    const sOn = [0, 0, 0], sOff = [0, 0, 0]; let n = 0
    for (let r = r0; r < r1; r++) for (let c = 0; c < w; c++) {
      const k = (r * w + c) * 4
      const d = Math.abs(on[k] - off[k]) + Math.abs(on[k + 1] - off[k + 1]) + Math.abs(on[k + 2] - off[k + 2])
      if (d < 6) continue
      for (let i = 0; i < 3; i++) { sOn[i] += on[k + i]; sOff[i] += off[k + i] }
      n++
    }
    if (n < 500) continue
    // local contrast: the luminance's standard deviation in 6 × 6 windows, where the blades are
    const sd = (A) => { let t = 0, m = 0
      for (let r = r0; r + 6 <= r1; r += 6) for (let c = 0; c + 6 <= w; c += 6) {
        let s1 = 0, s2 = 0, q = 0, hit = 0
        for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) { const k = ((r + i) * w + c + j) * 4, L = 0.2126 * A[k] + 0.7152 * A[k + 1] + 0.0722 * A[k + 2]; s1 += L; s2 += L * L; q++
          if (Math.abs(on[k] - off[k]) + Math.abs(on[k + 1] - off[k + 1]) + Math.abs(on[k + 2] - off[k + 2]) >= 6) hit++ }
        if (hit < 30) continue
        const mu = s1 / q; t += Math.sqrt(Math.max(0, s2 / q - mu * mu)) / Math.max(mu, 1); m++ }
      return m ? t / m : 0 }
    const cOn = sd(on), cOff = sd(off)
    const f = (s) => s.map((v) => (v / n).toFixed(0)).join(' ')
    console.log(`  rows ${(r0 / h).toFixed(2)}–${(r1 / h).toFixed(2)}  n ${n}  on ${f(sOn)}  off ${f(sOff)}  on/off ${sOn.map((v, i) => (v / sOff[i]).toFixed(3)).join(' ')}  contrast on ${(cOn * 100).toFixed(1)} % off ${(cOff * 100).toFixed(1)} %`)
    if (b < 3) { for (let i = 0; i < 3; i++) { tot.on[i] += sOn[i]; tot.off[i] += sOff[i] } tot.n += n }
  }
}
console.log(`FAR BANDS (the top three — the blades nearest the edge): on/off ${tot.on.map((v, i) => (v / tot.off[i]).toFixed(3)).join(' ')}`)
await browser.close()
