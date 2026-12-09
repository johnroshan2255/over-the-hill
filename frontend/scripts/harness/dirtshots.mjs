// dirtshots.mjs — THE DIRT AND THE RAIN ON IT (2026-12-09, docs/LOOK.md § The dirt as dirt): one page a weather
// (clear and rain by default, settled at once — ?weather=), the free camera put at each view, a shot of each and the
// sky's wet / rain read back.
//   node scripts/harness/dirtshots.mjs <outPrefix> "x:z:up:yaw:pitch,…" [weather …]
//   env: PORT (5210), Q (extra switches — e.g. "dirt=0": the A/B; "tier=low")
//   e.g. "205:250:1.8:1.57:-0.45" a valley track by Lookout Peak, "201:250:1.2:1.57:-0.9" the same looking down
import puppeteer from 'puppeteer-core'
const [pre, views, ...ws] = process.argv.slice(2)
const win = process.platform === 'win32'
const b = await puppeteer.launch({ executablePath: win ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: 'new', protocolTimeout: 900000, args: [...(win ? ['--use-angle=d3d11'] : []), '--mute-audio', '--window-size=1280,720'] })
for (const w of ws.length ? ws : ['clear', 'rain']) {
  const p = await b.newPage(); await p.setViewport({ width: 1280, height: 720 })
  await p.goto(`http://localhost:${process.env.PORT || 5210}/?weather=${w}&${process.env.Q ?? ''}&tier=high&hour=12&time=0&sound=0&save=0&tour=0&tips=0&hud=0`, { waitUntil: 'load' })
  await p.waitForFunction(() => window.__oth?.ready && window.__oth.car?.sim, { timeout: 300000, polling: 250 })
  for (const vv of views.split(',')) {
    await p.evaluate((a) => window.__oth.view(...a), vv.split(':').map(Number))
    await new Promise((r) => setTimeout(r, 4000))
    const st = await p.evaluate(() => { const u = window.__oth.atmos.uniforms; return `wet ${u.uWet.value.toFixed(2)} rain ${u.uRain.value.toFixed(2)}` })
    const f = `${pre}_${w}_${vv.replace(/\W/g, '_')}.png`
    await p.screenshot({ path: f }); console.log(f, st)
  }
  await p.close()
}
await b.close()
