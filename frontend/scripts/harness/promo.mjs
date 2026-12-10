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
const launch = () => puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', protocolTimeout: 1800000, args: ['--use-angle=metal', '--ignore-gpu-blocklist', '--enable-unsafe-webgpu', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'], defaultViewport: { width: W, height: H, deviceScaleFactor: 1 } })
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
