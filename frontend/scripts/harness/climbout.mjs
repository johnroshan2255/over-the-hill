// climbout.mjs [outDir] — THE OUTLAND'S TOWERS CLIMBED (2026-12-02: the whole country locked, ten regions out there —
// Regions.OUTLAND_REGIONS): for each (or ONLY=5,9 …) a game started beside its tower; the region's note filled
// (Survey.fill — notetest.mjs plays the note itself); on foot, a few steps from the ladder's foot, walked on to it;
// "Climb" offered; F: up and over the top, stood on the deck; the survey, the sweep, the region unlocked, paid, its
// places on the map. A shot from the deck of each into [outDir].   env: PORT (5200), TIER (low), ONLY
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const out = process.argv[2] ?? 'climbout'
fs.mkdirSync(out, { recursive: true })
const PORT = process.env.PORT || 5200, TIER = process.env.TIER || 'low'
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (c, what) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${what}`); if (!c) ok = false; return c }
const TOWERS = [[5, 4336, -2112], [6, 4080, 2872], [7, 64, -2752], [8, 5472, 5600], [9, -3312, -5424], [10, 2896, 1208], [11, -1528, 4120], [12, -1080, -4568], [13, -5112, 1288], [14, 1816, 5688]]
const only = process.env.ONLY ? process.env.ONLY.split(',').map(Number) : null
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 600000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--window-size=1280,720', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'], defaultViewport: { width: 1280, height: 720 } })
const st = (p) => p.evaluate(() => { const o = window.__oth; return { unlocked: [...o.regions.unlocked], coins: o.coins, climb: o.climb?.phase ?? null, map: o.mapOpen, prompt: document.querySelector('.oth-prompt')?.textContent ?? '' } })
for (const [id, tx, tz] of TOWERS) {
  if (only && !only.includes(id)) continue
  const p = await b.newPage()
  const errs = []; p.on('pageerror', (e) => errs.push(e.message))
  // (started 40 m off the tower — the car on the road by it)
  await p.goto(`http://localhost:${PORT}/?x=${tx + 30}&z=${tz + 30}&save=0&tier=${TIER}&hour=13&sound=0&tour=0&tips=0`, { waitUntil: 'load' })
  await p.waitForFunction(() => window.__oth?.ready, { timeout: 600000, polling: 500 })
  await sleep(2500)
  // (the start may be a slope: the handbrake held till the car stands; if it won't, the game started again on the
  // flattest ground within 60 m of the tower — read from the map)
  const kmh = () => p.evaluate(() => { const c = window.__oth.car; return Math.abs(c.sim.speedKmh ?? c.sim.speed * 3.6) })
  await p.keyboard.down('Space')
  for (let i = 0; i < 50 && (await kmh()) > 1.5; i++) await sleep(400)
  await p.keyboard.up('Space')
  // (…or the car in the ladder's way: the walk on to it blocked — High Meadow Watch's)
  const inWay = () => p.evaluate((id) => { const o = window.__oth, l = o.world.places.find((q) => q.id === o.regions.list[id].tower), z = 5.6; return Math.hypot(o.car.pos.x - (l.x + z * Math.sin(l.rot)), o.car.pos.z - (l.z + z * Math.cos(l.rot))) < 8 }, id)
  if ((await kmh()) > 1.5 || (await inWay())) {
    const at = await p.evaluate((id) => { const o = window.__oth, m = o.world.map, l = o.world.places.find((q) => q.id === o.regions.list[id].tower); let best = null
      for (let r = 14; r <= 60; r += 6) for (let a = 0; a < 6.28; a += 0.35) { const x = l.x + r * Math.cos(a), z = l.z + r * Math.sin(a), g = Math.max(Math.abs(m.height(x + 4, z) - m.height(x - 4, z)), Math.abs(m.height(x, z + 4) - m.height(x, z - 4))) / 8
        if (Math.hypot(x - (l.x + 5.6 * Math.sin(l.rot)), z - (l.z + 5.6 * Math.cos(l.rot))) < 14) continue
        if (!best || g < best.g) best = { x, z, g } }
      return best }, id)
    console.log(`  (rolled off its start or by the ladder: started again at ${at.x.toFixed(0)}, ${at.z.toFixed(0)} — a slope of ${(Math.atan(at.g) * 57.3).toFixed(1)}°)`)
    await p.goto(`http://localhost:${PORT}/?x=${at.x.toFixed(1)}&z=${at.z.toFixed(1)}&save=0&tier=${TIER}&hour=13&sound=0&tour=0&tips=0`, { waitUntil: 'load' })
    await p.waitForFunction(() => window.__oth?.ready, { timeout: 600000, polling: 500 })
    await sleep(2500)
    await p.keyboard.down('Space'); for (let i = 0; i < 30 && (await kmh()) > 1.5; i++) await sleep(400); await p.keyboard.up('Space')
  }
  const name = await p.evaluate((id) => window.__oth.regions.list[id].name, id)
  console.log(`\n— ${id} · ${name} —`)
  await p.evaluate((id) => window.__oth.survey.fill(id), id)
  await p.evaluate(() => window.__oth.foot())
  const outOk = await p.waitForFunction(() => window.__oth.onFoot && window.__oth.hero.state === 'move' && !window.__oth.cut, { timeout: 30000, polling: 200 }).then(() => true, () => false)
  if (!check(outOk, `${name}: out of the car on foot`)) { console.log('  the game:', JSON.stringify(await p.evaluate(() => { const o = window.__oth, c = o.car; return { onFoot: o.onFoot, state: o.hero.state, cut: !!o.cut, car: c?.pos && [Math.round(c.pos.x), Math.round(c.pos.y), Math.round(c.pos.z)], kmh: c?.sim ? Math.round(c.sim.speedKmh ?? c.sim.speed * 3.6) : null, ground: c?.pos ? Math.round(o.world.map.height(c.pos.x, c.pos.z)) : null } }))); await p.close(); continue }
  const f = await p.evaluate((id) => { const o = window.__oth, l = o.world.places.find((q) => q.id === o.regions.list[id].tower); const c = Math.cos(l.rot), s = Math.sin(l.rot), z = 2.65 + 0.3 + 0.45 + 2.2; return { x: l.x + z * s, z: l.z + z * c, h: l.rot, name: l.name } }, id)
  await p.evaluate((f) => { window.__oth.hero.appear(f.x, f.z, f.h); window.__oth.footCam() }, f)
  await sleep(1500)
  if (await p.evaluate(() => window.__oth.survey.noteOpen)) { await p.keyboard.press('Escape'); await sleep(400) }
  await p.keyboard.down('KeyW'); await sleep(700); await p.keyboard.up('KeyW'); await sleep(600)
  let s = await st(p)
  check(/Climb/.test(s.prompt), `${f.name}: at the ladder's foot — "${s.prompt}"`)
  await p.keyboard.press('KeyF')
  const t0 = Date.now()
  for (let i = 0; i < 90 && !['top', 'survey'].includes((await st(p)).climb); i++) await sleep(400)
  s = await st(p)
  check(s.climb === 'top' || s.climb === 'survey', `${f.name}: up and over the top in ${((Date.now() - t0) / 1000).toFixed(1)} s (${s.climb})`)
  const y = await p.evaluate((id) => { const o = window.__oth, l = o.world.places.find((q) => q.id === o.regions.list[id].tower); return { hero: o.hero.pos.y, deck: l.y + 13.24 } }, id)
  check(Math.abs(y.hero - y.deck) < 0.2, `${f.name}: stood on the deck (${y.hero.toFixed(2)} vs ${y.deck.toFixed(2)})`)
  await sleep(2500)
  await p.screenshot({ path: `${out}/${id}_${name.replace(/\W+/g, '_')}_deck.png` })
  for (let i = 0; i < 80 && !(await st(p)).unlocked.includes(id); i++) await sleep(400)
  s = await st(p)
  check(s.unlocked.includes(id) && s.coins >= 250, `${name} unlocked and paid (${JSON.stringify(s.unlocked)}, ${s.coins} ◆)`)
  const shown = await p.evaluate((id) => { const o = window.__oth, w = o.world, lm = w.landmarks; return w.places.filter((l) => o.regions.of(l.x, l.z).id === id && !lm.hidden(l)).length }, id)
  check(shown > 5, `${name}'s places on the map now (${shown})`)
  check(!errs.length, `${name}: no page errors${errs.length ? ': ' + errs.slice(0, 2).join(' | ') : ''}`)
  await p.close()
}
console.log(ok ? '\nall passed' : '\nFAILED')
await b.close()
process.exit(ok ? 0 : 1)
