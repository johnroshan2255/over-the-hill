import puppeteer from 'puppeteer-core'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--use-angle=d3d11', '--window-size=1280,720', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
p.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 300)))
await p.goto(`http://localhost:${process.env.PORT || 4174}/?save=0&intro=0&tour=0&tier=ultra&companion=off&solorace=0${process.env.QS || ''}`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready, { timeout: 240000, polling: 300 })
await sleep(2000)
const [X, Z] = (process.env.AT || '2678,148').split(',').map(Number)
// along the nearest outland road from there
const r = await p.evaluate((X, Z) => {
  const o = window.__oth, c = o.car, L = o.world.map.meta.outland?.roads?.lines ?? o.world.map.meta.outland?.trails?.lines ?? []
  let best = null, bd = 1e9
  for (const P of L) for (let i = 0; i < P.length - 1; i++) { const d = Math.hypot(P[i][0] - X, P[i][1] - Z); if (d < bd) { bd = d; best = [P, i] } }
  const [P, i] = best, h = Math.atan2(-(P[i + 1][0] - P[i][0]), -(P[i + 1][1] - P[i][1]))
  c.physics.follow(P[i][0], P[i][1]); c.placeAt(P[i][0], P[i][1], h)
  return { at: P[i], bd, ground: o.world.map.height(P[i][0], P[i][1]), wet: o.world.map.wetAt?.(P[i][0], P[i][1]) }
}, X, Z)
console.log(JSON.stringify(r))
await sleep(3000)
await p.keyboard.down('KeyW')
for (let i = 0; i < 8; i++) { await sleep(1000); console.log(i, JSON.stringify(await p.evaluate(() => { const c = window.__oth.car, s = c.sim; return { kmh: +(s.speed * 3.6).toFixed(1), x: +c.pos.x.toFixed(1), z: +c.pos.z.toFixed(1), gear: s.gear ?? s.dt?.gear, rpm: Math.round(s.rpm ?? 0), lim: s.speedLimit, onG: s.wheels?.map((w) => +(w.load ?? w.contact ?? 0).toFixed?.(0)) } }))) }
await p.keyboard.up('KeyW')
await p.screenshot({ path: 'C:/Users/johnr/AppData/Local/Temp/claude/s/610649807127/scratchpad/outdrive.png' })
await b.close()
