// grasscost.mjs — THE GRASS'S OWN COST (2026-12-01, the glade's optimisation): in one page, the frame with the grass
// drawn and with it hidden, alternately (ROUNDS × each, the honest pace — pace.mjs), at a view; the difference is the
// grass's own GPU time. And what it draws: each ring's tiles × vertices a tile (every one a vertex-shader run), the
// cotton's. Variants given as queries, each in a fresh page.
//   node scripts/harness/grasscost.mjs "tier=low" "tier=low&grass=glade"   env: PORT (5200) ROUNDS (5) VIEW (drive | x,z,agl,yaw,pitch)
import puppeteer from 'puppeteer-core'
import { PACE_FN } from './pace.mjs'
const PORT = process.env.PORT || 5200, ROUNDS = Number(process.env.ROUNDS || 5)
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const variants = process.argv.slice(2)
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 3600000, args: ['--disable-gpu-vsync', '--disable-frame-rate-limit', `--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--window-size=1920,1080', '--mute-audio'], defaultViewport: { width: 1920, height: 1080, deviceScaleFactor: 1 } })
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1] }
for (const q of variants) {
  const p = await b.newPage()
  p.on('pageerror', (e) => console.log('[pageerror]', e.message))
  await p.goto(`http://localhost:${PORT}/?hour=12&dpr=fixed&time=0&weather=clear&sound=0&save=0&tour=0&tips=0&${q}`, { waitUntil: 'load' })
  await p.waitForFunction(() => window.__oth?.ready && window.__oth.car?.sim, { timeout: 300000, polling: 250 })
  const V = process.env.VIEW || 'drive'
  await p.evaluate((V) => { const o = window.__oth; if (V === 'drive') o.drive(true); else { const [x, z, a, y, pi] = V.split(',').map(Number); o.view(x, z, a, y, pi) } }, V)
  await new Promise((r) => setTimeout(r, 4000))
  const drawn = await p.evaluate(() => {
    const g = window.__oth.world.grass
    const rings = g.rings.map((r) => ({ tiles: r.geo.instanceCount, verts: r.geo.attributes.aV.count, blades: r.blades }))
    const cotton = g.cotton ? g.cotton.mesh.children.reduce((s, m) => s + m.geometry.attributes.position.count, 0) : 0
    return { rings, cotton, total: rings.reduce((s, r) => s + r.tiles * r.verts, 0) + cotton }
  })
  const on = [], off = []
  for (let k = 0; k < ROUNDS; k++) {
    await p.evaluate(() => { window.__oth.parts().grass.visible = true }); on.push(await p.evaluate(PACE_FN(100, 400)))
    await p.evaluate(() => { window.__oth.parts().grass.visible = false }); off.push(await p.evaluate(PACE_FN(100, 400)))
  }
  const a = med(on), c = med(off)
  console.log(`${q.padEnd(40)} frame ${a.toFixed(3)} ms, without the grass ${c.toFixed(3)} — the grass ${(a - c).toFixed(3)} ms · ${(drawn.total / 1e6).toFixed(2)} M vertex runs (${drawn.rings.map((r) => `${r.tiles}×${r.verts}`).join(' + ')}${drawn.cotton ? ` + cotton ${drawn.cotton}` : ''})`)
  await p.close()
}
await b.close()
