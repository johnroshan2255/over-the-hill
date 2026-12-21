// close shots in the snowland (temporary): a spruce, a broadleaf, a rock, a Wardens' ruin
import puppeteer from 'puppeteer-core'
const OUT = process.argv[2] || '.', TAG = process.env.TAG || 'c', sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', args: ['--window-size=1600,900', '--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] })
const p = await b.newPage(); await p.setViewport({ width: 1600, height: 900 })
const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && /shader|glsl|compile/i.test(m.text())) errs.push(m.text().slice(0, 600)) })
await p.evaluateOnNewDocument(() => { if (!sessionStorage.getItem('t.s')) { sessionStorage.setItem('t.s', '1'); localStorage.setItem('oth.tour', '1'); localStorage.setItem('oth.howto', '1'); sessionStorage.setItem('overhill.erase', '1') } })
await p.goto(`http://localhost:5200/?sound=0&solorace=0&intro=0&snowpatch=0&hour=${process.env.HOUR || 11}&x=-3250&z=350${process.env.Q ? '&' + process.env.Q : ''}`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready && window.__oth.car?.sim, { timeout: 600000, polling: 500 })
await sleep(12000)
await p.evaluate(() => { const c = document.querySelector('canvas'); for (const el of document.body.querySelectorAll('*')) if (el !== c && !el.contains(c)) el.style.visibility = 'hidden' })
const views = await p.evaluate(() => {
  const o = window.__oth, m = o.world.map, t = o.world.trees, v = {}
  for (const [k, sp, d] of [['spruce', 0, 1.3], ['birch', 3, 1.5], ['spruce2', 0, 3]]) {
    const s = t.clearShot(-3250, 350, sp, 7, d, 0.7)
    if (s) v[k] = [s.cx, Math.max(m.height(s.cx, s.cz) + 1.7, s.y + s.h * (d > 2 ? 0.9 : 0.45)), s.cz, s.x, s.y + s.h * 0.45, s.z]
  }
  const rk = (o.world.rocks.all ?? []).map((r) => r.x !== undefined ? r : { x: r.p?.x, z: r.p?.z, s: r.s }).filter((r) => Math.hypot(r.x + 3250, r.z - 350) < 600).sort((a, b) => (b.s ?? b.r ?? 0) - (a.s ?? a.r ?? 0))[0]
  if (rk) v.rock = [rk.x + 6, m.height(rk.x + 6, rk.z + 6) + 2.5, rk.z + 6, rk.x, m.height(rk.x, rk.z) + 1, rk.z]
  v.ruin = [-2708 + 18, m.height(-2690, 99) + 6, 81 + 18, -2708, m.height(-2708, 81) + 2, 81]
  v.temple = [-3696 - 16, m.height(-3712, -10) + 9, 6 - 16, -3696, m.height(-3696, 6) + 2, 6]
  return v
})
for (const [k, v] of Object.entries(views)) {
  await p.evaluate((v) => window.__oth.camAt(v), v); await sleep(3500)
  await p.screenshot({ path: `${OUT}/close_${TAG}_${k}.png` })
}
console.log(Object.keys(views).join(' '), errs.length ? 'ERRORS ' + errs.slice(0, 2).join(' | ') : 'no errors')
await b.close()
