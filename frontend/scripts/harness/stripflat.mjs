// stripflat.mjs — THE AIRSTRIPS FLAT IN THE LOADED GAME (docs/AIRSTRIPS.md: after the load's own shaping of the ground —
// mapPrep keeps off them): every 2 m over each strip's surface, its height off its plane and from one point to the next.
// Run after any map bake (and after airstrips.mjs).   node scripts/harness/stripflat.mjs   env: PORT (5200)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const STRIPS = JSON.parse(fs.readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../src/oth/airstrips.json'), 'utf8')).strips
const PORT = process.env.PORT || 5200
const b = await puppeteer.launch({ executablePath: process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', protocolTimeout: 900000, args: [process.platform === 'win32' ? '--use-angle=d3d11' : '--use-angle=metal', '--mute-audio'] })
const p = await b.newPage()
await p.goto(`http://localhost:${PORT}/?play=1&tier=low&sound=0&tour=0&tips=0&save=0`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready, { timeout: 300000, polling: 500 })
const r = await p.evaluate((STRIPS) => STRIPS.map((s) => {
  const m = window.__oth.world.map, a = (s.heading * Math.PI) / 180, ux = Math.sin(a), uz = Math.cos(a), vx = uz, vz = -ux
  const h = (u, v) => m.height(s.x + ux * u + vx * v, s.z + uz * u + vz * v)
  const L = s.length, W = 24, hA = h(-L / 2, 0), hB = h(L / 2, 0), k = (hB - hA) / L
  let worst = 0, bump = 0
  for (let u = -L / 2; u <= L / 2; u += 2) for (let v = -W / 2; v <= W / 2; v += 2) {
    const d = h(u, v) - (hA + k * (u + L / 2)); worst = Math.max(worst, Math.abs(d))
    if (u + 2 <= L / 2) bump = Math.max(bump, Math.abs(h(u + 2, v) - h(u, v) - k * 2))
  }
  return `${s.name}: off the plane ≤ ${(worst * 100).toFixed(1)} cm, step-to-step ≤ ${(bump * 100).toFixed(1)} cm per 2 m`
}), STRIPS)
console.log(r.join('\n'))
await b.close()
