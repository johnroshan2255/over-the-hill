// THE ROCK FACES ROUND STILLWATER FIELD (2026-12-07 — the user: "never make rock texture white like this, always our grey,
// and no stretching — like the valley's rock"): the steepest faces within 600 m of the strip, shot from 70 m, beside
// the valley's own rock faces for the A/B.   node scripts/harness/rockshots.mjs   env: OUT, Q (more URL params), TAG
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const OUT = process.env.OUT || 'C:/Users/johnr/AppData/Local/Temp/claude/s/444566117958/scratchpad/rock'
const TAG = process.env.TAG || 'a'
fs.mkdirSync(OUT, { recursive: true })
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 900000, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
p.on('pageerror', (e) => console.log('pageerror', e.message))
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
await p.goto(`http://localhost:5200/?at=plane&hour=${process.env.HOUR || 15}&weather=clear&sound=0&tour=0&tips=0&save=0&hud=0${process.env.Q ?? ''}`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready && window.__oth.plane?.ready, { timeout: 600000, polling: 500 })
await wait(4000)
// the steepest faces: near the strip, and in the valley (the box: |x|,|z| < 2500)
const spots = await p.evaluate(() => {
  const m = window.__oth.world.map, H = (x, z) => m.height(x, z)
  const steep = (x, z) => { const gx = (H(x + 4, z) - H(x - 4, z)) / 8, gz = (H(x, z + 4) - H(x, z - 4)) / 8; return { s: Math.hypot(gx, gz), gx, gz } }
  const find = (cx, cz, r0, r1, n) => {
    const all = []
    for (let r = r0; r <= r1; r += 25) for (let a = 0; a < 6.283; a += 12 / r) { const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r; if (m.waterAt(x, z) !== null) continue; const s = steep(x, z); if (s.s > 1.0) all.push({ x, z, ...s }) }
    all.sort((a, b) => b.s - a.s)
    const out = []
    for (const c of all) { if (out.every((o) => Math.hypot(o.x - c.x, o.z - c.z) > 150)) out.push(c); if (out.length >= n) break }
    return out
  }
  return { strip: find(5150, -1668, 120, 650, 4), valley: find(0, 0, 300, 2400, 3) }
})
console.log(JSON.stringify(spots, (k, v) => (typeof v === 'number' ? +v.toFixed(2) : v)))
const shoot = async (name, s) => {
  // (from 70 m out down the slope — the face's downhill side — at its height, looking at it)
  const l = Math.hypot(s.gx, s.gz), dx = -s.gx / l, dz = -s.gz / l
  const cx = s.x + dx * 70, cz = s.z + dz * 70
  await p.evaluate((cx, cz, x, z) => {
    const o = window.__oth, m = o.world.map, hy = m.height(x, z), cy = Math.max(m.height(cx, cz) + 2, hy - 10)
    const yaw = Math.atan2(-(x - cx), -(z - cz)), pitch = Math.atan2(hy - cy, Math.hypot(x - cx, z - cz))
    o.view(cx, cz, cy - m.height(cx, cz), yaw, pitch)
  }, cx, cz, s.x, s.z)
  await wait(2500)
  await p.screenshot({ path: `${OUT}/${TAG}_${name}.png` })
}
for (const [i, s] of spots.strip.entries()) await shoot(`strip${i}`, s)
for (const [i, s] of spots.valley.entries()) await shoot(`valley${i}`, s)
await b.close()
