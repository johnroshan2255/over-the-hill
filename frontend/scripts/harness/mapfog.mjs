// mapfog.mjs — THE WHOLE COUNTRY UNDER FOG (2026-12-02, the user: "make sure the entire map is hidden … lock all of it,
// add several regions … mark the plane on the map … make sure the minimap is optimised — only render what shows, white
// and light"): a new game — the full map zoomed out to the whole country (all fog but the towers and your plane), the
// minimap (its view all fog: drawn as fog alone — Radar.lastDraw.open false); then The Fork unlocked (the valley's
// first), then the plane's own region (the outland's): the map again, the minimap's redraw timed (ms) in each.
//   node scripts/harness/mapfog.mjs [outDir]        env: PORT (5200)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const out = process.argv[2] ?? 'fogshots'
fs.mkdirSync(out, { recursive: true })
const PORT = process.env.PORT || 5200
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 600000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--mute-audio'], defaultViewport: { width: 1280, height: 800 } })
const p = await b.newPage()
const errs = []; p.on('pageerror', (e) => errs.push(e.message))
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
await p.goto(`http://localhost:${PORT}/?x=-330&z=-120&hour=12&sound=0&tour=0&tips=0&save=0&radar=1`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready && window.__oth.plane?.ready, { timeout: 600000, polling: 500 })
await p.waitForFunction(() => { const R = window.__oth.regions; return R.warm(50) }, { timeout: 120000, polling: 500 })
await wait(2000)
let ok = true
const check = (c, what, d = '') => { console.log(`${c ? 'PASS' : 'FAIL'}  ${what}${d ? '  (' + d + ')' : ''}`); if (!c) ok = false }
const state = () => p.evaluate(() => {
  const o = window.__oth, R = o.regions, lm = o.world.landmarks
  const shown = o.world.places.filter((l) => !lm.hidden(l))
  return { regions: R.list.length, unlocked: [...R.unlocked], half: R.half, shownPlaces: shown.length, shownTowers: shown.filter((l) => l.kind === 'tower').length,
    // (the garages too: on the map from the start — docs/GARAGE.md, 2026-12-03; Shops.ts's ids 410–413)
    shownShops: shown.filter((l) => l.id >= 410 && l.id <= 413).length,
    // (the petrol stations: on the map from the start, as the garages — 2026-12-12)
    shownPumps: shown.filter((l) => l.kind === 'fuel').length,
    radar: { ...o.radar.lastDraw }, outlandOpen: (o.world.map.meta.outland?.places ?? []).filter((q) => R.open(q.x, q.z)).length }
})
// the minimap's redraws timed: 20 forced, the mean
const timeRadar = () => p.evaluate(async () => {
  const r = window.__oth.radar, ms = []
  for (let i = 0; i < 20; i++) { r.mpp0 = 0; await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res))); ms.push(r.lastDraw.ms) }
  ms.sort((a, b) => a - b)
  return { median: ms[10], open: r.lastDraw.open }
})
const mapShot = async (name) => {
  await p.evaluate(() => { const o = window.__oth; if (!o.mapOpen) o.mapView.toggle() })
  await wait(600)
  // (zoomed right out: the whole country)
  await p.evaluate(() => { const v = window.__oth.mapView; for (let i = 0; i < 12; i++) v.zoomBy(1.25) })
  await wait(1500)
  await p.screenshot({ path: `${out}/${name}_map.png` })
  await p.evaluate(() => window.__oth.mapView.toggle())
  await wait(800)
  await p.screenshot({ path: `${out}/${name}_minimap.png`, clip: { x: 0, y: 0, width: 420, height: 320 } })
}
const s0 = await state()
console.log('a new game', JSON.stringify(s0))
check(s0.regions === 15, 'fifteen regions — the valley\'s five, the outland\'s ten', `${s0.regions}`)
check(s0.half === 6144, 'the fog over the whole country', `±${s0.half} m`)
check(s0.unlocked.length === 0 && s0.shownPlaces === s0.shownTowers + s0.shownShops + s0.shownPumps, 'nothing shown under the fog but the towers, the garages and the petrol stations', `${s0.shownPlaces} shown, ${s0.shownTowers} towers, ${s0.shownShops} garages, ${s0.shownPumps} pumps`)
check(s0.outlandOpen === 0, 'the outland\'s places all under fog')
const t0 = await timeRadar()
check(!t0.open, 'the minimap, all fog: drawn as fog alone', `${t0.median.toFixed(2)} ms a redraw`)
await mapShot('0_new')
// The Fork (the valley's first region)
await p.evaluate(() => window.__oth.unlockRegion(2))
await p.waitForFunction(() => !window.__oth.mapOpen && !window.__oth.regions.reveal, { timeout: 30000, polling: 250 }); await wait(500)
const s1 = await state(), t1 = await timeRadar()
console.log('The Fork open', JSON.stringify(s1), JSON.stringify(t1))
check(s1.shownPlaces > s0.shownPlaces, 'The Fork\'s places shown', `${s1.shownPlaces}`)
check(t1.open, 'the minimap there drawn whole', `${t1.median.toFixed(2)} ms a redraw`)
await mapShot('1_fork')
// the plane's own region (Stillwater Field's — the outland's)
const pr = await p.evaluate(() => { const o = window.__oth, pp = o.plane.pos; return o.regions.of(pp.x, pp.z).id })
await p.evaluate((id) => window.__oth.unlockRegion(id), pr)
await p.waitForFunction(() => !window.__oth.mapOpen && !window.__oth.regions.reveal, { timeout: 30000, polling: 250 }); await wait(500)
const s2 = await state()
console.log(`region ${pr} open`, JSON.stringify(s2))
check(s2.outlandOpen > 0, 'its outland places shown', `${s2.outlandOpen}`)
await mapShot('2_plane_region')
console.log(`errors ${errs.length}${errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''}`)
console.log(ok && !errs.length ? '\nall passed' : '\nFAILED')
await b.close()
process.exit(ok && !errs.length ? 0 : 1)
