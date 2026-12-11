// knollpad.mjs — THE KNOLL'S GROUND round a new game's spawn (start.ts spawn): the heights on a 2 m grid ±R m, and
// where a car may be left (tooSteep's test: the ground 3 m round, eight ways, none past 0.3) — a map printed, '#' too
// steep, '.' fine, 'S' the spawn; the count of fine spots in each ring.
//   node scripts/harness/knollpad.mjs   env: PORT (5200), R (40), Q (extra query, e.g. knollpad=0)
import puppeteer from 'puppeteer-core'
const PORT = process.env.PORT || 5200, R = Number(process.env.R || 40)
const CHROME = process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--use-angle=metal', '--ignore-gpu-blocklist', '--window-size=960,540', '--mute-audio'], defaultViewport: { width: 960, height: 540 } })
const p = await b.newPage()
p.on('pageerror', (e) => console.log('[page]', e.message))
await p.goto(`http://localhost:${PORT}/?tier=low&save=0&dpr=fixed&companion=off&${process.env.Q || ''}`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready && window.__oth.car?.sim, { timeout: 180000, polling: 250 })
const out = await p.evaluate((R) => {
  const o = window.__oth, m = o.map, P = o.car.pos, cx = Math.round(P.x), cz = Math.round(P.z)
  const steep = (x, z, k) => { const h0 = m.height(x, z); for (let a = 0; a < 8; a++) if (Math.abs(m.height(x + Math.cos(a * Math.PI / 4) * 3, z + Math.sin(a * Math.PI / 4) * 3) - h0) > 3 * k) return true; return false }
  const rows = [], rings = {}
  for (let dz = -R; dz <= R; dz += 2) {
    let s = ''
    for (let dx = -R; dx <= R; dx += 2) {
      const x = cx + dx, z = cz + dz, d = Math.hypot(dx, dz)
      const ok = !steep(x, z, 0.3) && m.waterAt(x, z) === null
      if (d <= R) { const k = Math.min(4, Math.floor(d / 10)); rings[k] ??= [0, 0]; rings[k][1]++; if (ok) rings[k][0]++ }
      s += dx === 0 && dz === 0 ? 'S' : d > R ? ' ' : ok ? '.' : '#'
    }
    rows.push(s)
  }
  const hs = []; for (let dz = -20; dz <= 20; dz += 5) { const r = []; for (let dx = -20; dx <= 20; dx += 5) r.push(m.height(cx + dx, cz + dz).toFixed(1)); hs.push(r.join(' ')) }
  return { car: [+P.x.toFixed(1), +P.y.toFixed(1), +P.z.toFixed(1)], heading: +o.car.sim.heading.toFixed(2), rows, rings, hs }
}, R)
console.log('car', out.car, 'heading', out.heading)
console.log('fine / all by 10 m ring:', JSON.stringify(out.rings))
console.log(out.rows.join('\n'))
console.log('heights every 5 m ±20 (rows z, cols x):\n' + out.hs.join('\n'))
await b.close()
