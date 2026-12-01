// gearshot.mjs [outDir] [ids…] — THE EVENTS' GEAR ON EVERY CAR (2026-12-01 — docs/events/REWARDS.md, src/oth/Gear.ts):
// each car loaded wearing the roof rack and the light bar (?gear=rack,lightbar), the roof it measured printed (its top,
// its footprint) and checked — the rack's feet on it, inside its edge; then a frame from above its front quarter by
// day, and one at night with the lamps on (the light bar's lenses lit). Needs `npm run dev`.
//   node scripts/harness/gearshot.mjs screenshots/gear            env: PORT=5200, TIER (high), NIGHT=0 (day only)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const [out = 'screenshots/gear', ...only] = process.argv.slice(2)
fs.mkdirSync(out, { recursive: true })
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--mute-audio', '--window-size=900,600'], defaultViewport: { width: 900, height: 600 } })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const kit = Object.keys(JSON.parse(fs.readFileSync(new URL('../../src/gameplay/vehicle/cars.json', import.meta.url), 'utf8')))
const ids = only.length ? only : ['offroader', ...kit]
let bad = 0
const rows = []
for (const id of ids) {
  for (const night of process.env.NIGHT === '0' ? [false] : [false, true]) {
    const p = await b.newPage(); const errs = []
    p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) errs.push(m.text().slice(0, 200)) })
    await p.goto(`http://localhost:${process.env.PORT || 5200}/?tier=${process.env.TIER || 'high'}&dpr=fixed&time=0&hour=${night ? 22 : 14}&weather=clear&sound=0&save=0&tour=0&tips=0&car=${id}&gear=rack,lightbar`, { waitUntil: 'load' })
    try { await p.waitForFunction(() => window.__oth?.ready && window.__oth.car.sim && window.__oth.car.worn.worn.drawn, { timeout: 120000, polling: 200 }) } catch { console.log(id, 'NO GEAR DRAWN', errs.join(' | ')); bad++; await p.close(); continue }
    await sleep(1200)
    if (!night) {
      const w = await p.evaluate(() => { const c = window.__oth.car, r = c.worn.worn.roof, m = c.model; return { roof: r, half: m.half, front: m.front, rear: m.rear } })
      const r = w.roof
      const ok = !!r && r.x0 > -w.half.x - 0.05 && r.x1 < w.half.x + 0.05 && r.z0 > w.front - 0.05 && r.z1 < w.rear + 0.05 && r.y > 1.0
      if (!ok) bad++
      rows.push(`${ok ? 'PASS' : 'FAIL'}  ${id.padEnd(12)} roof at ${r?.y.toFixed(2)} m, ${(r ? r.x1 - r.x0 : 0).toFixed(2)} × ${(r ? r.z1 - r.z0 : 0).toFixed(2)} m (the car ${(w.half.x * 2).toFixed(2)} × ${(w.rear - w.front).toFixed(2)})`)
      console.log(rows[rows.length - 1])
    }
    // (above the front left quarter, looking down at the roof)
    await p.evaluate((night) => {
      const o = window.__oth, c = o.car, q = c.root.quaternion, P = c.root.position, m = c.model, r = c.worn.worn.roof
      if (night) c.lightMode = 'on'
      const V = (x, y, z) => o.camera.position.clone().set(x, y, z).applyQuaternion(q).add(P)
      const a = V(-m.half.x - 2.6, (r?.y ?? 1.8) + 1.9, m.front - 2.4), t = V(0, (r?.y ?? 1.6) - 0.1, ((r?.z0 ?? 0) + (r?.z1 ?? 0)) / 2)
      o.view(a.x, a.z, a.y - o.world.map.height(a.x, a.z), Math.atan2(-(t.x - a.x), -(t.z - a.z)), Math.atan2(t.y - a.y, Math.hypot(t.x - a.x, t.z - a.z)))
    }, night)
    await sleep(night ? 1500 : 900)
    await p.screenshot({ path: `${out}/${id}${night ? '_night' : ''}.jpg`, quality: 78 })
    if (errs.length) { console.log(id, 'errors:', errs.slice(0, 3).join(' | ')); bad++ }
    await p.close()
  }
}
await b.close()
console.log(bad ? `\nthe gear: ${bad} FAILED` : `\nthe gear: ALL ${ids.length} cars fitted`)
process.exit(bad ? 1 : 0)
