// THE KESTREL'S WRECK (PlaneWreck.ts — 2026-12-07): board on Stillwater Field, dive into the field at ~50 m/s; then
// the hull's height over the ground second by second (it must lie on it, not sink), the pieces thrown and where they
// lie (over the ground, at rest), shots from a camera stood off; then R — the pieces gone, the plane whole.
//   node scripts/harness/planewreck.mjs [OUT=dir] [URL=http://localhost:5210]
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const arg = Object.fromEntries(process.argv.slice(2).map((a) => a.split('=')))
const OUT = arg.OUT ?? '/tmp/planewreck', BASE = arg.URL ?? 'http://localhost:5210'
fs.mkdirSync(OUT, { recursive: true })
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : 'metal'
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 900000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
const errs = []
p.on('pageerror', (e) => { errs.push(e.message); console.log('pageerror', e.message) })
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
await p.goto(`${BASE}/?at=plane&hour=11&weather=clear&sound=0&tour=0&tips=0&save=0`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready && window.__oth.plane?.ready, { timeout: 600000, polling: 500 })
await wait(3000)
await p.evaluate(() => { window.__oth.plane.reset(); window.__oth.boardPlane() })
await wait(1000)
await p.evaluate(() => {
  const s = window.__oth.plane.sim
  s.aids = 'off'
  s.p.y += 70
  const f = { x: -Math.sin(s.heading), z: -Math.cos(s.heading) }
  s.v.x = f.x * 22; s.v.y = -42; s.v.z = f.z * 22
  const yaw = s.heading, pt = -35 * Math.PI / 180, cy = Math.cos(yaw / 2), sy = Math.sin(yaw / 2)
  s.q = { x: cy * Math.sin(pt / 2), y: sy * Math.cos(pt / 2), z: -sy * Math.sin(pt / 2), w: cy * Math.cos(pt / 2) }
  s.airborne = 2; s.wheelAir.fill(2); s.jumped()
})
const st = () => p.evaluate(() => {
  const o = window.__oth, pl = o.plane, s = pl.sim, m = o.world.map
  const w = pl.wreck, pcs = w.pieces.map((d) => ({ dy: +(d.p.y - m.height(d.p.x, d.p.z)).toFixed(2), half: +Math.min(d.half.x, d.half.y, d.half.z).toFixed(2), rest: d.rest, far: +Math.hypot(d.p.x - s.p.x, d.p.z - s.p.z).toFixed(1) }))
  return { wreck: s.wrecked, blown: w.blown, hullAgl: +(s.p.y - m.height(s.p.x, s.p.z)).toFixed(2), speed: +Math.hypot(s.v.x, s.v.y, s.v.z).toFixed(1), x: +s.p.x.toFixed(0), z: +s.p.z.toFixed(0), pieces: pcs.length, resting: pcs.filter((d) => d.rest).length, under: pcs.filter((d) => d.dy < d.half - 0.05).length, spread: pcs.length ? Math.max(...pcs.map((d) => d.far)) : 0 }
})
let crashAt = null
for (let t = 0; t < 40; t++) { await wait(150); const s = await st(); if (s.wreck) { crashAt = s; break } }
console.log('crashed', crashAt)
const look = async (name, d, h) => {
  await p.evaluate((d, h) => {
    const o = window.__oth, s = o.plane.sim, m = o.world.map, x = s.p.x + d, z = s.p.z + d
    const dy = m.height(x, z) + h - s.p.y
    o.view(x, z, h, Math.atan2(d, d), -Math.atan2(dy, Math.SQRT2 * d))
  }, d, h)
  await wait(400)
  await p.screenshot({ path: `${OUT}/${name}.png` })
}
for (const t of [0.6, 1.2, 2, 4, 8, 14]) {
  await wait(t * 1000 - (t === 0.6 ? 0 : 0))
  console.log(`+${t}s`, JSON.stringify(await st()))
  if (t === 4) { await look('wreck_fire', 16, 8); await look('wreck_column', 30, 3); console.log('dust live', await p.evaluate(() => window.__oth.parts().dust.visible)) }
}
await look('wreck_near', 12, 9)
await look('wreck_far', 26, 30)
// R: back on a strip, whole — the pieces gone
await p.evaluate(() => { window.__oth.plane.reset() })
await wait(800)
console.log('after R', JSON.stringify(await st()), await p.evaluate(() => { const pl = window.__oth.plane; return { prop: pl.parts.get('prop').scale.x, wing: pl.parts.get('wing_L_out').scale.x } }))
console.log('errors', errs.length)
await b.close()
