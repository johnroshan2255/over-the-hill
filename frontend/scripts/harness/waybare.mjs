// FLAT BARE ROCK BY A WAY (2026-12-08 — the user's frame: a track across a flat grey sheet; ocrop.ts): round every
// narrow way's points (paths.ts and the towns' alleys), 4 m out four ways, in the outland: where the rock (B) reaches the
// outland paint's bare rock (> 0.225 — OBARE_T less its noise) on the flat (steep < 0.06) — the ground a way runs over
// is never a flat grey sheet (mapPrep.outcropRock, MapData.keepOutcrops). PASS: none, every kind.
//   node scripts/harness/waybare.mjs
import puppeteer from 'puppeteer-core'
const b = await puppeteer.launch({ executablePath: process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', protocolTimeout: 900000, args: [`--use-angle=${process.platform === 'win32' ? 'd3d11' : 'metal'}`, '--ignore-gpu-blocklist', '--mute-audio'] })
const p = await b.newPage()
await p.goto(`http://localhost:${process.env.PORT || 5200}/?hour=14&time=0&sound=0&hud=0&tour=0&tips=0&save=0`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready, { timeout: 600000, polling: 500 })
const out = (await p.evaluate(() => {
  const m = window.__oth.world.map, P = m.meta.paths, out = {}
  P.lines.forEach((L, li) => {
    const k = `${P.kind[li]}:${P.to[li]?.split(' ')[0] ?? ''}`
    const o = (out[k] ??= { lines: 0, n: 0, flat: 0 }); o.lines++
    for (let i = 0; i < L.length; i++) {
      const [x, z] = L[i]
      if (m.inBox(x, z)) continue
      for (const a of [0, 1.57, 3.14, 4.71]) { const px = x + Math.cos(a) * 4, pz = z + Math.sin(a) * 4; if (m.inBox(px, pz)) continue; o.n++; if (m.far.blue(px, pz) > 0.225 && m.far.steep(px, pz) < 0.06) o.flat++ }
    }
  })
  return out
}))
let bad = 0
for (const [k, o] of Object.entries(out)) { console.log(k.padEnd(18), String(o.lines).padStart(3), 'lines', String(o.n).padStart(6), 'points', String(o.flat).padStart(4), 'flat bare'); bad += o.flat }
console.log(bad ? 'FAIL ' + bad : 'ALL PASS')
await b.close()
