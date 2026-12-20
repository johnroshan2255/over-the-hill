// reallamps.mjs — THE REAL HEADLIGHTS (LampShadow.ts): the start's decision (its console line, the details), then
// shots at night — the painted beams and the real ones with their shadows, from the chase camera on the road.
//   node scripts/harness/reallamps.mjs [out dir]        env Q (extra URL params), VIEWS ("x,z,yaw;…")
import puppeteer from 'puppeteer-core'
import { mkdirSync } from 'node:fs'
const out = process.argv[2] || '.cache/reallamps'
mkdirSync(out, { recursive: true })
const CHROME = process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--disable-gpu-vsync', '--disable-frame-rate-limit', `--use-angle=${process.platform === 'win32' ? 'd3d11' : 'metal'}`, '--ignore-gpu-blocklist', '--enable-unsafe-webgpu', '--window-size=1600,900', '--mute-audio'], defaultViewport: { width: 1600, height: 900 } })
const p = await b.newPage()
p.on('console', (m) => { const t = m.text(); if (/\[lamps\]|naga:/.test(t) || m.type() === 'error' && !/favicon|404/.test(t)) console.log('  console:', t.slice(0, 400)) })
p.on('pageerror', (e) => console.log('  page error:', e.message.slice(0, 300)))
await p.goto(`http://localhost:${process.env.PORT || 5200}/?tier=ultra&hour=22&time=0&weather=clear&sound=0&save=0&reallamps=${process.env.RL || 'test'}${process.env.Q ? '&' + process.env.Q : ''}`, { waitUntil: 'load', timeout: 180000 })
await p.waitForFunction(() => window.__oth?.ready && window.__oth.car?.sim && window.__oth.lampShadow?.verdict && !window.__oth.lampShadow.verdict.due, { timeout: 240000, polling: 250 })   // (measured in play since 2026-12-20: the verdict once it is)
console.log('verdict', JSON.stringify(await p.evaluate(() => window.__oth.lampShadow.verdict)))
console.log('sys', JSON.stringify(await p.evaluate(() => window.__oth.lampShadow.sys)))
const views = (process.env.VIEWS || '-4203.7,-4388.3,2.356;-1396,-44,-0.785;380,-950,1.2').split(';').map((s) => s.split(',').map(Number))
let k = 0
for (const [x, z, yaw] of views) {
  await p.evaluate((x, z, yaw) => { const o = window.__oth; o.physics.follow(x, z); o.car.placeAt(x, z, yaw) }, x, z, yaw)
  await p.keyboard.down('Space')
  await new Promise((r) => setTimeout(r, 4000))
  for (const real of [false, true]) {
    await p.evaluate((r) => { window.__oth.lampShadow.real = r }, real)
    await new Promise((r) => setTimeout(r, 1200))
    await p.screenshot({ path: `${out}/v${k}_${real ? 'real' : 'painted'}.png` })
  }
  k++
}
await b.close()
