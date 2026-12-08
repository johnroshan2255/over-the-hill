// THE OUTLAND HAND-BAKED, SEEN (2026-12-08 — scripts/oth/handbake.mjs): the same views in the valley and out in the
// outland — on the ground at a car's height and from 120 m up — for the eye, beside handbaked.mjs's numbers.
//   node scripts/harness/handshots.mjs   env: OUT, TAG, PORT (5200), Q (extra switches), VIEWS ("x,z,up,yaw,pitch;…")
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
import os from 'node:os'
const OUT = process.env.OUT || `${os.tmpdir()}/handshots`
const TAG = process.env.TAG || 'a'
fs.mkdirSync(OUT, { recursive: true })
const WIN = process.platform === 'win32'
const b = await puppeteer.launch({ executablePath: WIN ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', protocolTimeout: 900000, args: [`--use-angle=${WIN ? 'd3d11' : 'metal'}`, '--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
p.on('pageerror', (e) => console.log('pageerror', e.message))
p.on('console', (m) => { if (m.type() === 'error') console.log('console', m.text().slice(0, 300)) })
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
await p.goto(`http://localhost:${process.env.PORT || 5200}/?hour=15&weather=clear&time=0&sound=0&hud=0&tour=0&tips=0&save=0&freeze=1&deck=0&adaptive=0${process.env.Q || ''}`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready, { timeout: 600000, polling: 500 })
await wait(5000)
// (name, x, z, up, yaw, pitch) — the valley's first, then the outland's
const VIEWS = process.env.VIEWS ? process.env.VIEWS.split(';').map((t, i) => [`v${i}`, ...t.split(',').map(Number)]) : [
  ['valley-air', -600, 900, 140, 0.6, -0.42],
  ['valley-ground', 291, 331, 2.2, 0.8, -0.05],
  ['out-air-sw', -3345, -4700, 140, 0.0, -0.42],
  ['out-air-ne', 4274, 4600, 140, 0.0, -0.42],
  ['out-air-w', -1016, -2700, 140, 0.0, -0.42],
  ['out-air-e', 4600, 1300, 140, 2.2, -0.42],
  ['out-ground-sw', -3345, -4983, 2.2, 0.4, -0.05],
  ['out-ground-ne', 4274, 4346, 2.2, 2.6, -0.05],
  ['out-ground-w', -1016, -3005, 2.2, 1.2, -0.05],
]
for (const [name, x, z, up, yaw, pitch] of VIEWS) {
  await p.evaluate((x, z, up, yaw, pitch) => window.__oth.view(x, z, up, yaw, pitch), x, z, up, yaw, pitch)
  await wait(up > 20 ? 6000 : 3500)
  await p.screenshot({ path: `${OUT}/${TAG}_${name}.png` })
  console.log(`${OUT}/${TAG}_${name}.png`)
}
await b.close()
