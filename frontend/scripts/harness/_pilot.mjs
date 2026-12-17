import puppeteer from 'puppeteer-core'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--use-angle=d3d11', '--window-size=1280,720', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
p.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 300)))
await p.goto(`http://localhost:${process.env.PORT || 4174}/?save=0&intro=0&tour=0&tier=ultra&companion=off&solorace=0${process.env.QS || ''}`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready, { timeout: 240000, polling: 300 })
await sleep(2000)
const WAY = +(process.env.WAY ?? 12), KIND = process.env.KIND || 'road'
await p.evaluate((WAY, KIND) => {
  const o = window.__oth, m = o.world.map.meta, car = o.car
  const L = KIND === 'road' ? m.outland.trails.lines[WAY] : m.trails.lines[WAY]
  const pts = []; for (let i = 1; i < L.length; i++) { const [ax, az] = L[i - 1], [bx, bz] = L[i], d = Math.hypot(bx - ax, bz - az); for (let s = 0; s < d; s += 2) pts.push([ax + (bx - ax) * (s / d), az + (bz - az) * (s / d)]) }
  car.physics.follow(pts[0][0], pts[0][1]); car.placeAt(pts[0][0], pts[0][1], Math.atan2(-(pts[3][0] - pts[0][0]), -(pts[3][1] - pts[0][1])))
  let idx = 0
  window.__log = []
  car.pilot = (dt, sim) => {
    const t = sim.body.translation()
    let bi = idx, bd = 1e18
    for (let i = Math.max(0, idx - 5); i < Math.min(pts.length, idx + 60); i++) { const d = (pts[i][0] - t.x) ** 2 + (pts[i][1] - t.z) ** 2; if (d < bd) { bd = d; bi = i } }
    idx = bi
    const v = Math.abs(sim.speed), P = pts[Math.min(pts.length - 1, idx + Math.round((5 + 0.55 * v) / 2))]
    let err = Math.atan2(-(P[0] - t.x), -(P[1] - t.z)) - sim.heading
    err = Math.atan2(Math.sin(err), Math.cos(err))
    const c = sim.controls
    c.boost = false; c.footBrake = 0; c.lift = 0; c.parked = false; c.handbrake = false
    c.steer = Math.max(-1, Math.min(1, -err * 2.2))
    const over = v - 22
    c.throttle = over < 0 ? Math.min(1, -over * 0.4 + 0.35) : 0
    c.brake = over > 1.5
    if (window.__log.length < 4000) window.__log.push([+(v * 3.6).toFixed(1), idx, +c.throttle.toFixed(2), c.brake, +err.toFixed(2), sim.gear ?? null, +(sim.speedLimit ?? 0).toFixed(2)])
    return true
  }
}, WAY, KIND)
for (let i = 0; i < 6; i++) { await sleep(1000); console.log(i, JSON.stringify(await p.evaluate(() => window.__log.at(-1)))) }
await b.close()
