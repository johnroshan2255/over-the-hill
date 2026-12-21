// promo.mjs <out> — THE PREVIEW VIDEO'S FOOTAGE (2026-12-10, CrazyGames: "15–20 s, 1080p 16:9 and 2:3, no sound, the
// static cover as the opening frame"). The game drawn OFFLINE on a VIRTUAL CLOCK: requestAnimationFrame and
// performance.now / Date.now are the harness's — each frame is exactly 1/FPS s of the game's time however long headless
// Chrome takes to draw it, so the footage is as smooth as the game at 60 fps (rain, wind, water, the film, the
// physics all on the same clock). Each frame a JPEG: <out>/<scene>/f_00000.jpg.
//   node scripts/harness/promo.mjs <out>                       env: W (1920) H (1080) FPS (30) TIER (ultra)
//   SCENES='film:0-86'            the opening film between those seconds (several: film:24-27,film:31-33.5)
//          'tree'                 the World Tree's grove at night, the fireflies (a slow push in)
//          'crash'                a car driven into the rocks at speed until it burns and blows
//          'garage'               the garage's turntable, the paint changed as it turns
//          'snow:3' / 'snow:blizzard' the snowland's road at 13:00 (a heavy spell), the car already under snow — or the
//                                 world raining there: a blizzard (2026-12-21)
//          'wrecker:3'            the tow truck by Falls Road Garage, our car up on its wheel lift, towed — seen from
//                                 beside the truck (2026-12-21)
// The film's place cards and its SKIP are hidden (no words in the footage); the HUD is the film's: none.
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
import path from 'node:path'
const OUT = process.argv[2] || 'promo'
const W = +(process.env.W || 1920), H = +(process.env.H || 1080), FPS = +(process.env.FPS || 30), PORT = process.env.PORT || 5200
const SCENES = (process.env.SCENES || 'film:0-86').split(',').map((s) => s.trim()).filter(Boolean)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const CLOCK = () => {
  const rNow = performance.now.bind(performance), rRAF = window.requestAnimationFrame.bind(window), rCAF = window.cancelAnimationFrame.bind(window), dNow = Date.now
  let virt = false, vt = 0, d0 = 0, id = 1
  const q = new Map()
  performance.now = () => (virt ? vt : rNow())
  Date.now = () => (virt ? d0 + vt : dNow())
  window.requestAnimationFrame = (cb) => { if (!virt) return rRAF(cb); const i = id++; q.set(i, cb); return -i }
  window.cancelAnimationFrame = (i) => { if (i < 0) q.delete(-i); else rCAF(i) }
  window.__vclock = {
    on() { if (virt) return; vt = rNow(); d0 = dNow() - vt; virt = true },
    /** one frame of `ms`: the callbacks waiting run with the new time (those they ask for wait for the next) */
    step(ms) { vt += ms; const cbs = [...q.values()]; q.clear(); for (const c of cbs) { try { c(vt) } catch (e) { console.error(e) } } return cbs.length },
  }
}
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const launch = () => puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 1800000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--enable-unsafe-webgpu', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'], defaultViewport: { width: W, height: H, deviceScaleFactor: 1 } })
const HIDE = '.oth-intro-card, .oth-intro-skip, .oth-crate-btn, .oth-toast, .oth-perftag, .oth-skip, .oth-beam, .oth-fs, .oth-menubtn, .oth-wheel-btn { display: none !important; }'

async function page(b, query, title = false) {
  const p = await b.newPage()
  p.on('pageerror', (e) => console.log('[pageerror]', e.message.slice(0, 160)))
  await p.evaluateOnNewDocument(CLOCK)
  await p.goto(title ? `http://localhost:${PORT}/?sound=0` : `http://localhost:${PORT}/?tier=${process.env.TIER || 'ultra'}&sound=0&save=0&tour=0&tips=0&solorace=0&${query}`, { waitUntil: 'load' })
  if (!title) await p.waitForFunction(() => window.__oth?.ready, { timeout: 900000, polling: 250 })
  await p.addStyleTag({ content: HIDE })
  return p
}
/** n frames of the scene (`each(i)` before frame i is drawn: the scene's own moves) into dir */
async function roll(p, dir, n, each, warm = 4) {
  fs.mkdirSync(dir, { recursive: true })
  const ms = 1000 / FPS
  for (let i = 0; i < warm; i++) { if (each) await each(-1); await p.evaluate((ms) => window.__vclock.step(ms), ms) }
  const t0 = Date.now()
  for (let i = 0; i < n; i++) {
    if (each) await each(i)
    await p.evaluate((ms) => window.__vclock.step(ms), ms)
    await p.screenshot({ path: path.join(dir, `f_${String(i).padStart(5, '0')}.jpg`), type: 'jpeg', quality: 94, optimizeForSpeed: true })
    if (i % 150 === 149) console.log(`  ${dir}: ${i + 1}/${n} (${((Date.now() - t0) / (i + 1)).toFixed(0)} ms a frame)`)
  }
}

/** everything but the canvas hidden (the HUD — no words in the footage) */
const bare = (p) => p.evaluate(() => { const c = document.querySelector('canvas'); for (const el of document.body.querySelectorAll('*')) if (el !== c && !el.contains(c)) el.style.visibility = 'hidden' })
/** n frames stepped and not recorded */
const run = async (p, n) => { for (let i = 0; i < n; i++) await p.evaluate(() => window.__vclock.step(1000 / 30)) }

const b = await launch()
for (const s of SCENES) {
  const [kind, arg] = s.split(':')
  if (kind === 'film') {
    const p = await page(b, 'intro=1')
    await p.waitForFunction(() => window.__oth.intro?.on, { timeout: 600000, polling: 250 })
    await p.evaluate(() => { window.__oth.intro.paused = true })
    await sleep(5000) // (the film's cars and the plane fetched)
    for (const seg of arg.split('+')) {
      const [a, z] = seg.split('-').map(Number)
      await p.evaluate((a) => { window.__oth.intro.paused = true; window.__oth.intro.seek(a) }, a)
      await sleep(1500)
      await p.evaluate(() => window.__vclock.on())
      // (a few frames held on its first second — the world's streaming settles — then the film runs)
      for (let i = 0; i < 20; i++) await p.evaluate((a) => { window.__oth.intro.seek(a); window.__vclock.step(1000 / 30) }, a)
      await p.evaluate(() => { window.__oth.intro.paused = false })
      await roll(p, path.join(OUT, `film_${a}-${z}`), Math.round((z - a) * FPS), null, 0)
      await p.evaluate(() => { window.__oth.intro.paused = true })
    }
    await p.close()
  } else if (kind === 'tree') {
    // the World Tree's grove at 22:30: a slow push in over a root pool, the fireflies up
    const p = await page(b, `intro=0&at=tree&hour=${process.env.TREEH || 20.1}&time=0&weather=clear`)
    await sleep(6000)
    const c = { x: 3648, z: 4960 } // (the World Tree — meta.json, kind 'worldtree')
    const gy = await p.evaluate((c) => window.__oth.height(c.x, c.z), c)
    await p.evaluate(() => document.body.classList.add('oth-cine-on'))
    await p.evaluate(() => window.__vclock.on())
    const n = Math.round((+(arg || 3)) * FPS)
    await roll(p, path.join(OUT, 'tree'), n, async (i) => {
      const u = Math.max(0, i) / n, a = 3.6 + u * 0.2, r = 170 - u * 30
      const x = c.x + Math.sin(a) * r, z = c.z + Math.cos(a) * r
      await p.evaluate((x, z, c, gy, u) => { const h = window.__oth.height(x, z); window.__oth.camAt([x, Math.max(h + 4, gy + 8) + u * 4, z, c.x, gy + 70, c.z]) }, x, z, c, gy, u)
    }, 10)
    await p.close()
  } else if (kind === 'crash') {
    // the evening light; the car run at a tall pine at ~70 km/h from 45 m (crashprobe: flat ground, nothing between),
    // seen from the side by the tree; then its engine set burning (the damage's own rounds into the bay) and on till it
    // blows — from a little further off
    const T = { x: -986.8, z: -1392.9 }, S = { x: -1018.6, z: -1361.1 }
    const p = await page(b, 'intro=0&hour=17.6&time=0&weather=clear&companion=0')
    await p.waitForFunction(() => window.__oth.car?.sim, { timeout: 600000, polling: 300 })
    const hd = Math.atan2(T.x - S.x, T.z - S.z) + Math.PI
    await p.evaluate((S, hd) => window.__oth.car.placeAt(S.x, S.z, hd), S, hd)
    console.log('  crash: heading', hd)
    await sleep(3000)
    await p.evaluate(() => document.body.classList.add('oth-cine-on'))
    await p.evaluate(() => window.__vclock.on())
    await p.keyboard.down('KeyW')
    // the run-up unrecorded till the car is 28 m off
    for (let i = 0; i < 400; i++) {
      await p.evaluate(() => window.__vclock.step(1000 / 30))
      const d = await p.evaluate((T) => { const P = window.__oth.car.root.position; return Math.hypot(P.x - T.x, P.z - T.z) }, T)
      if (d < 30) break
    }
    let hitAt = -1
    await roll(p, path.join(OUT, 'crash'), Math.round(3.2 * FPS), async (i) => {
      if (hitAt < 0 && i >= 0) { const k = await p.evaluate(() => window.__oth.car.speedKmh); if (i > 5 && k < 25) { hitAt = i; await p.keyboard.up('KeyW') } }
    }, 0)
    await p.keyboard.up('KeyW')
    console.log('  crash: the blow at frame', hitAt, JSON.stringify(await p.evaluate(() => { const d = window.__oth.car.damage; return { engine: Math.round(d.engine), whole: d.whole, panes: d.panes.filter((x) => x.state).length } })))
    // the fire
    const burn = await p.evaluate(() => {
      const c = window.__oth.car, d = c.damage, q = c.root.quaternion, P = c.root.position
      const fwd = P.clone().set(0, 0, -1).applyQuaternion(q)
      let n = 0
      while (!d.burning && n < 300) { const v = P.clone().set(d.vent.x, d.vent.y - 0.2, d.vent.z).applyQuaternion(q).add(P); c.shot(v.x, v.y, v.z, fwd.x, fwd.y, fwd.z); n++ }
      return { burning: d.burning, burn: d.burn }
    })
    console.log('  crash: burning', JSON.stringify(burn))
    for (let i = 0; i < Math.max(0, (burn.burn - 2.2)) * 30; i++) await p.evaluate(() => window.__vclock.step(1000 / 30))
    await roll(p, path.join(OUT, 'blast'), Math.round(4.5 * FPS), null, 0)
    await p.close()
  } else if (kind === 'snow') {
    // THE SNOWLAND (docs/PLAN_snowland.md): its road in at 13:00 — a heavy spell (snowCore ~0.8) —, the car parked a
    // minute in the fall first (the snow on it, the roads filling), then driven along the road on the chase camera
    const storm = arg === 'blizzard'
    const p = await page(b, `intro=0&hour=13&time=0&weather=${storm ? 'rain' : 'clear'}&companion=0`)
    await p.waitForFunction(() => window.__oth.car?.sim, { timeout: 600000, polling: 300 })
    const pts = await p.evaluate(async () => {
      const S = await import('/src/oth/snowland.ts'), m = window.__oth.world.map.meta
      let best = null
      for (const L of [...m.trails.lines, ...(m.outland?.trails?.lines ?? [])]) for (const pts of [L, [...L].reverse()]) {
        const a = pts.findIndex(([x, z]) => S.snowOutside(x, z) === 0)
        if (a < 0) continue
        let c = a; while (c + 1 < pts.length && S.snowOutside(pts[c + 1][0], pts[c + 1][1]) === 0) c++
        if (!best || c - a > best.length) best = pts.slice(a, c + 1)
      }
      return best
    })
    console.log('  snow: road points in the core', pts?.length)
    const i0 = Math.min(10, pts.length - 40), [x, z] = pts[i0], [nx, nz] = pts[i0 + 3]
    await p.evaluate((x, z, h) => window.__oth.car.placeAt(x, z, h), x, z, Math.atan2(-(nx - x), -(nz - z)))
    await sleep(9000)
    await bare(p)
    await p.evaluate(() => window.__vclock.on())
    await run(p, storm ? 600 : 1500) // (the snow laid on the car: 20 / 50 s in the fall)
    // THE DRIVER (drivetour.mjs's): look ahead along the road, the wheel against the heading's error, ~32 km/h
    await p.evaluate((pts) => {
      const car = window.__oth.car
      let idx = 0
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
        const over = v - 9
        c.throttle = over < 0 ? Math.min(1, -over * 0.4 + 0.35) : 0
        c.brake = over > 1.5
        return true
      }
    }, pts.slice(i0))
    await run(p, 90)
    await roll(p, path.join(OUT, storm ? 'blizzard' : 'snow'), Math.round((storm ? 3 : +(arg || 3)) * FPS), null, 0)
    await p.close()
  } else if (kind === 'wrecker') {
    // THE WRECKER (docs/WRECKER.md — wreckertest.mjs's steps 1–3 in real time): out of our car, into the tow truck by
    // Falls Road Garage, the lift down, backed under our car's front, up — then towed, on the virtual clock
    const p = await page(b, `intro=0&hour=${process.env.WRECKH || 12}&time=0&weather=clear&companion=off&car=sierra`)
    await p.waitForFunction(() => window.__oth.car?.sim, { timeout: 600000, polling: 300 })
    const key = async (code) => { await p.keyboard.down(code); await sleep(60); await p.keyboard.up(code) }
    const until = async (f, ms = 20000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await p.evaluate(f)) return true; await sleep(150) } return false }
    const shop = await p.evaluate(() => {
      const o = window.__oth, s = o.shops.list.find((q) => q.l.name === 'Falls Road Garage'), c = o.car, at = o.shops.local(s, 0, 0, 22)
      c.physics.follow(at.x, at.z); c.placeAt(at.x, at.z, s.l.rot + Math.PI)
      return s.l.id
    })
    await sleep(2500)
    await until(() => window.__oth.wrecker.state.bays.some((b) => b.drawn), 30000)
    await p.evaluate(() => window.__oth.foot())
    await until(() => window.__oth.hero.root.visible && window.__oth.hero.state === 'move' && !window.__oth.fuel.gate.cut)
    await p.evaluate((id) => {
      const o = window.__oth, rc = o.wrecker.bays.find((b) => b.shop.l.id === id).rc, d = rc.driverSeat.door.applyQuaternion(rc.root.quaternion).add(rc.root.position)
      o.hero.shift(d.x - o.hero.pos.x, o.height(d.x, d.z) + 0.05 - o.hero.pos.y, d.z - o.hero.pos.z)
    }, shop)
    await sleep(600)
    await p.evaluate(() => window.__oth.foot())
    await until(() => window.__oth.car.id === 'wrecker' && !window.__oth.fuel.gate.onFoot && !window.__oth.fuel.gate.cut)
    await sleep(1500)
    // (the truck set on the apron's track, 32 m out, facing down it — it drives straight off along it)
    await p.evaluate((id) => { const o = window.__oth, s = o.shops.list.find((q) => q.l.id === id), at = o.shops.local(s, 0, 0, 32); o.car.physics.follow(at.x, at.z); o.car.placeAt(at.x, at.z, s.l.rot + Math.PI) }, shop)
    await sleep(2000)
    await key('KeyI')
    await until(() => { const s = window.__oth.wrecker.state.lift; return s.state === 1 && !s.busy }, 8000)
    await p.evaluate(() => {
      const o = window.__oth, W = o.wrecker, own = W.own.rc, tr = own.model, c = o.car, V = c.pos.constructor
      const ax = new V((tr.wheelPos[0][0] + tr.wheelPos[1][0]) / 2, tr.wheelPos[0][1], (tr.wheelPos[0][2] + tr.wheelPos[1][2]) / 2)
      ax.applyQuaternion(own.root.quaternion).add(own.root.position)
      const f = new V(0, 0, -1).applyQuaternion(own.root.quaternion), h = Math.atan2(-f.x, -f.z)
      const c0 = W.cradleRest(c.model, c.rig, new V()), zz0 = c0.z + 0.25, cs = Math.cos(h), sn = Math.sin(h)
      const x = ax.x - (c0.x * cs + zz0 * sn), z = ax.z - (-c0.x * sn + zz0 * cs)
      c.physics.follow(x, z); c.placeAt(x, z, h)
    })
    await until(() => !!window.__oth.wrecker.state.under, 8000)
    await sleep(1500)
    await bare(p)
    await p.evaluate(() => window.__vclock.on())
    // (the camera beside the truck, a little ahead, moving with it: the hook, the lifted car behind)
    const cam = () => p.evaluate(() => {
      const o = window.__oth, tr = o.car.root, q = tr.quaternion, P = tr.position, V = P.constructor
      const f = new V(0, 0, -1).applyQuaternion(q), r = new V(1, 0, 0).applyQuaternion(q)
      const sd = +(window.__wrSide ?? -1)
      const cx = P.x + r.x * 6.5 * sd + f.x * 1.5, cz = P.z + r.z * 6.5 * sd + f.z * 1.5
      const tx = P.x - f.x * 3.2, tz = P.z - f.z * 3.2
      o.camAt([cx, Math.max(o.height(cx, cz) + 1.9, P.y + 1.5), cz, tx, P.y + 0.4, tz])
    })
    // (recorded: the lift goes up — I —, the car's front off the ground; then away, towed)
    let towing = false
    await roll(p, path.join(OUT, 'wrecker'), Math.round((+(arg || 5)) * FPS), async (i) => {
      if (i === 6) { await p.keyboard.down('KeyI'); await p.evaluate(() => window.__vclock.step(1000 / 30)); await p.keyboard.up('KeyI') }
      if (i > 12 && !towing && (await p.evaluate(() => { const s = window.__oth.wrecker.state; return s.lift.state === 2 && !s.lift.busy }))) {
        towing = true; console.log('  wrecker: up at frame', i)
        // (driven straight out from the garage's door, ~12 km/h: the wheel against the heading's error to a point 40 m on)
        await p.evaluate((id) => {
          const o = window.__oth, s = o.shops.list.find((q) => q.l.id === id), G = o.shops.local(s, 0, 0, 90)
          o.car.pilot = (dt, sim) => {
            const t = sim.body.translation()
            let err = Math.atan2(-(G.x - t.x), -(G.z - t.z)) - sim.heading
            err = Math.atan2(Math.sin(err), Math.cos(err))
            const c = sim.controls, v = Math.abs(sim.speed)
            c.boost = false; c.footBrake = 0; c.lift = 0; c.parked = false; c.handbrake = false
            c.steer = Math.max(-1, Math.min(1, -err * 2.2)); c.throttle = v < 3.4 ? 0.7 : 0; c.brake = false
            return true
          }
        }, shop)
      }
      await cam()
    }, 6)
    await p.keyboard.up('KeyW')
    await p.close()
  } else if (kind === 'garage') {
    // the title's GARAGE: the workshop, the car on its turntable, turned (D held)
    const p = await page(b, '', true)
    await p.waitForFunction(() => [...document.querySelectorAll('button.oh-item')].some((x) => /^Garage/.test(x.textContent)), { timeout: 600000, polling: 300 })
    await sleep(3000)
    await p.evaluate(() => [...document.querySelectorAll('button.oh-item')].find((x) => /^Garage/.test(x.textContent)).click())
    await sleep(6000)
    await p.evaluate(() => window.__vclock.on())
    await p.keyboard.down('KeyD')
    await roll(p, path.join(OUT, 'garage'), Math.round((+(arg || 3)) * FPS), null, 10)
    await p.keyboard.up('KeyD')
    await p.close()
  }
}
await b.close()
console.log('done')
