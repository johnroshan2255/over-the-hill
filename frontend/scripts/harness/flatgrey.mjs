// FLAT GREY GROUND (2026-12-08 — the user's frame: a flat grey expanse, a track across it, logs lying on it: "never
// make rock texture plane / flat"): the outland's mires (MapData.mires), and the outland's rock on the flat, shot from
// 30 m back at a car's height and from 25 m up — what the flat grey is; Q="&ocrop=0" the A/B (ocrop.ts).
//   node scripts/harness/flatgrey.mjs  env: OUT, TAG, Q, N (4), MIRES (1: the mires too), SPOTS ("x,z;…": these spots instead)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const OUT = process.env.OUT || `${(await import('node:os')).tmpdir()}/flat`
const TAG = process.env.TAG || 'a', N = Number(process.env.N || 4)
fs.mkdirSync(OUT, { recursive: true })
const b = await puppeteer.launch({ executablePath: process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', protocolTimeout: 900000, args: [`--use-angle=${process.platform === 'win32' ? 'd3d11' : 'metal'}`, '--ignore-gpu-blocklist', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
p.on('pageerror', (e) => console.log('pageerror', e.message))
p.on('console', (m) => { if (m.type() === 'error' || /shader|GLSL|compile/i.test(m.text())) console.log('console', m.text().slice(0, 300)) })
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
await p.goto(`http://localhost:${process.env.PORT || 5200}/?hour=${process.env.HOUR || 14}&weather=${process.env.WEATHER || 'cloudy'}&time=0&sound=0&hud=0&tour=0&tips=0&save=0${process.env.Q ?? ''}`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready, { timeout: 600000, polling: 500 })
await wait(4000)
const spots = await p.evaluate((N, MI) => {
  const m = window.__oth.world.map, out = []
  if (MI) for (const M of m.mires.slice(0, N)) out.push({ kind: 'mire', x: M.x, z: M.z, r: M.r })
  // the outland's rock on the flat: its mask's rock over 0.5 where the slope is under 0.15, out of the box
  const mo = new Float32Array(4), found = []
  for (let z = -m.play + 200; z < m.play - 200 && found.length < N; z += 97) for (let x = -m.play + 200; x < m.play - 200 && found.length < N; x += 97) {
    if (m.inBox(x, z) || m.waterAt(x, z) !== null) continue
    const r = m.outlandMaskAt(x, z, mo)[0]
    const sl = Math.hypot(m.height(x + 3, z) - m.height(x - 3, z), m.height(x, z + 3) - m.height(x, z - 3)) / 6
    if (r > 0.6 && sl < 0.12 && found.every((f) => Math.hypot(f.x - x, f.z - z) > 800)) found.push({ kind: 'flatrock', x, z, r })
  }
  return [...out, ...found]
}, N, !!process.env.MIRES)
if (process.env.SPOTS) { spots.length = 0; for (const t of process.env.SPOTS.split(";")) { const [x, z] = t.split(",").map(Number); spots.push({ kind: "spot", x, z, r: 0 }) } }
console.log(JSON.stringify(spots.map((s) => [s.kind, Math.round(s.x), Math.round(s.z), +s.r.toFixed(2)])))
for (const [i, s] of spots.entries()) {
  for (const [v, back, up, pitch] of [['low', 30, 2.2, -0.12], ['high', 40, 25, -0.5]]) {
    await p.evaluate((s, back, up, pitch) => { window.__oth.view(s.x, s.z + back, up, 0, pitch) }, s, back, up, pitch)
    await wait(2500)
    await p.screenshot({ path: `${OUT}/${TAG}_${i}_${s.kind}_${v}.png` })
  }
}
await b.close()
