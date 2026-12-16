// THE HEIGHTS' MIST (2026-12-16 — PassMist.ts, Atmosphere uHighMist): shots from the user's top by the Twin Guardians
// (1110, −2369) at 14:12 and from the highest tops of the map, each three ways — as now (the veil), ?highmist=0 (none:
// as it was since b241d32), ?passmist=1&highmist=0 (the old pass's cloud: the white) — and the veil's amount and the
// ground's height there. Needs the dev server (PORT, 5200).   node scripts/harness/highmist.mjs <outdir>
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const out = process.argv[2] || '/tmp/highmist'
fs.mkdirSync(out, { recursive: true })
const PORT = process.env.PORT || 5200, HOUR = Number(process.env.HOUR || 14.2)
const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new',
  args: ['--use-angle=metal', '--ignore-gpu-blocklist', '--window-size=1280,720', '--mute-audio'],
  defaultViewport: { width: 1280, height: 720 },
})
const page = await browser.newPage()
page.on('pageerror', (e) => console.log('[pageerror]', e.message))
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let tops = null
const WAYS = [['veil', ''], ['none', '&highmist=0'], ['pass', '&passmist=1&highmist=0']]
for (const [way, q] of WAYS) {
  await page.goto(`http://localhost:${PORT}/?tier=high&hour=${HOUR}&drive=0&dpr=fixed&time=0&intro=0&tour=0${q}`, { waitUntil: 'load' })
  await page.waitForFunction(() => window.__oth && window.__oth.ready, { timeout: 90_000, polling: 200 })
  await page.waitForFunction(() => window.__oth.outlandPlaced !== false, { timeout: 300_000, polling: 200 })
  if (!tops) {
    // the user's spot, then the three highest tops ≥ 1.5 km apart, and a middling one (~330 m: the veil part-way)
    tops = await page.evaluate(() => {
      const o = window.__oth, pts = []
      for (let x = -5800; x <= 5800; x += 100) for (let z = -5800; z <= 5800; z += 100) pts.push([x, z, o.height(x, z)])
      pts.sort((a, b) => b[2] - a[2])
      const pick = [{ name: 'guardians', x: 1110, z: -2369 }]
      for (const p of pts) { if (pick.length >= 4) break; if (pick.every((q) => Math.hypot(q.x - p[0], q.z - p[1]) > 1500)) pick.push({ name: `top${pick.length}`, x: p[0], z: p[1] }) }
      const mid = pts.find((p) => p[2] > 320 && p[2] < 340)
      if (mid) pick.push({ name: 'mid', x: mid[0], z: mid[1] })
      return pick
    })
  }
  for (const t of tops) for (const [yn, yaw] of [['n', 0], ['s', Math.PI], ['e', -Math.PI / 2]]) {
    await page.evaluate((t, yaw, h) => { const o = window.__oth; o.setHour(h); o.view(t.x, t.z, 2.5, yaw, -0.06) }, t, yaw, HOUR)
    await sleep(yn === 'n' ? 9000 : 2500)   // (the veil eases in over a few seconds)
    const st = await page.evaluate(() => { const o = window.__oth, c = o.camera?.position; return { high: +(o.atmos?.uniforms.uHighMist?.value ?? -1).toFixed(2), mist: +(o.atmos?.uniforms.uMist?.value ?? -1).toFixed(2), g: c ? Math.round(o.height(c.x, c.z)) : null } })
    await page.screenshot({ path: `${out}/${t.name}_${yn}_${way}.png` })
    console.log(`${t.name} (${t.x}, ${t.z}) ground ${st.g} m · ${yn} · ${way}: uHighMist ${st.high} uMist ${st.mist}`)
  }
}
await browser.close()
