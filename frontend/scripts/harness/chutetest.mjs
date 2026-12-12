// chutetest.mjs — THE PARACHUTE IN SOLO (2026-12-12, docs/PLAN_fuel_chute.md §6): the four airstrips' circles and the
// card (BUY 150 ◆, one carried); no parachute — F in flight does nothing but say so, the plane flies on with you in it;
// with one — out of the door: FREE FALL (the fall's clip, ~50 m/s at most), OPENED with Space (the canopy drawn, the
// hang's clip, ~5 m/s down), steered with D, LANDED on foot (the landing's steps); opened BY ITSELF at 150 m; jumped
// too low — down hard; the companion in the co-pilot's seat jumps with you, opens and lands near you. Shots of each.
//   node scripts/harness/chutetest.mjs <outDir>   env PORT (5200), TIER (high)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const out = process.argv[2] ?? 'chute'
fs.mkdirSync(out, { recursive: true })
const PORT = process.env.PORT || 5200, BASE = `http://localhost:${PORT}`, TIER = process.env.TIER || 'high'
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (c, what, detail = '') => { console.log(`${c ? 'PASS' : 'FAIL'}  ${what}${detail ? `  (${detail})` : ''}`); if (!c) ok = false; return c }
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 240000, args: ['--disable-gpu-vsync', '--disable-frame-rate-limit', `--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--window-size=1280,720', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
const errs = []
p.on('pageerror', (e) => { if (!/AudioContext/.test(e.message)) { errs.push(e.message); console.log('[err]', e.message) } })
const Q = `tier=${TIER}&hour=12&weather=clear&tour=0&intro=0&solorace=0&tips=0&events=0&companion=friend`
await p.goto(`${BASE}/?save=0&at=plane&${Q}`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready && window.__oth.plane?.ready, { timeout: 240000, polling: 300 })
await sleep(3000)
const shot = (name) => p.screenshot({ path: `${out}/${name}.png` })
const C = () => p.evaluate(() => window.__oth.fuel.chute())
const state = () => p.evaluate(() => { const o = window.__oth; return { flying: o.flying, onFoot: o.onFoot, chutes: o.fuel.chutes, coins: o.journal.coins, chute: o.fuel.chute(), rigs: o.fuel.rigs(), clip: o.hero.playing, comp: o.fuel.comp(), toast: document.querySelector('.oth-toast')?.textContent ?? '' } })
const key = async (code, ms = 120) => { await p.keyboard.down(code); await sleep(ms); await p.keyboard.up(code) }

// 1 · THE CIRCLES: one by each strip's yard; in one, the card — bought, one carried, never two
const shops = await p.evaluate(() => window.__oth.fuel.chuteShops())
check(shops.length === 4, 'a parachute circle by each of the four strips', shops.map((s) => s.name).join(', '))
await p.evaluate(() => { window.__oth.journal.coins = 1000 })
const outOfCar = async () => { await p.evaluate(() => { const o = window.__oth; if (!o.onFoot) o.foot() }); await p.waitForFunction(() => window.__oth.onFoot && !window.__oth.fuel.chuteGate().cut, { timeout: 20000, polling: 100 }) }
await outOfCar()
await p.evaluate((s) => { const o = window.__oth; o.hero.appear(s.x, s.z, 0); o.footCam() }, shops[0])
await sleep(2500)
let card = await p.evaluate(() => window.__oth.fuel.chuteCard())
check(!!card && /parachute/i.test(card) && /150/.test(card), 'the card in the circle', card ?? 'none')
await shot('card')
const c0 = await p.evaluate(() => window.__oth.journal.coins)
await key('KeyY')
await sleep(400)
let s = await state()
check(s.chutes === 1 && c0 - s.coins === 150, 'Y: a parachute bought for 150 ◆', `${s.chutes} carried, −${c0 - s.coins} ◆`)
await key('KeyY'); await sleep(300)
s = await state()
check(s.chutes === 1 && c0 - s.coins === 150, 'never two', `${s.chutes} carried`)
check(await p.evaluate(() => !document.querySelector('.oth-coins .k.p').classList.contains('none')), 'the parachute on the HUD')

/** In the Kestrel at `agl` m over the ground, level at ~50 m/s, the test pilot holding it level. */
const fly = async (agl, x = null, z = null) => {
  await p.evaluate(() => { const o = window.__oth; if (!o.flying) o.boardPlane() })
  await sleep(1500)
  await p.evaluate((agl, x0, z0) => {
    const o = window.__oth, pl = o.plane, s = pl.sim, m = o.world.map
    const x = x0 ?? s.p.x, z = z0 ?? s.p.z, h = s.heading
    const P = new pl.pos.constructor(x, m.height(x, z) + agl, z)
    const q = new pl.root.quaternion.constructor().setFromAxisAngle(new pl.pos.constructor(0, 1, 0), h)
    const v = new pl.pos.constructor(-Math.sin(h) * 50, 0, -Math.cos(h) * 50)
    pl.takeOver(P, q, v, 0)
    pl.pilot = (s) => { const c = s.ctl; c.throttle = 0.8; c.pitch = Math.max(-0.5, Math.min(0.6, (0.0 - Math.asin(s.v.y / Math.max(1, s.speed))) * 3)); c.roll = -s.bank * 2 }
  }, agl, x, z)
  await sleep(1500)
}
/** Wait till the jump is over (on foot, no flight) — up to `ms`; what it went through. */
const ride = async (ms, each = null) => {
  const seen = { maxV: 0, phases: new Set(), openAgl: null, rig: false, pack: false, fallClip: false, hangClip: false, compOpen: false }
  const t0 = Date.now()
  let last = null
  while (Date.now() - t0 < ms) {
    const st = await state()
    const c = st.chute
    if (c) {
      seen.maxV = Math.max(seen.maxV, -c.vy)
      if (!seen.phases.has('open') && c.phase !== 'fall') seen.openAgl = c.agl
      seen.phases.add(c.phase)
      last = c
    }
    if (st.rigs.me) seen.rig = true
    if (st.rigs.pack) seen.pack = true
    if (st.clip === 'chute_fall') seen.fallClip = true
    if (st.clip === 'chute_hang') seen.hangClip = true
    if (st.comp?.chute && st.comp.chute.phase !== 'fall') seen.compOpen = true
    if (each) await each(st)
    if (!c && !st.flying && st.onFoot && st.clip !== 'chute_land' && Date.now() - t0 > 1500) break
    await sleep(150)
  }
  return { ...seen, last, ms: Date.now() - t0 }
}

// 2 · NO PARACHUTE: F in flight — the door stays shut, the plane flies on with you in it
await p.evaluate(() => { window.__oth.fuel.chutes = 0 })
await fly(600)
await key('KeyF'); await p.evaluate(() => { window.__oth.plane.pilot = null })
await sleep(800)
s = await state()
check(s.flying && !s.chute, 'no parachute: F in flight — still in the plane', `flying ${s.flying}`)
check(/parachute/i.test(s.toast), 'and told why', s.toast)

// 3 · WITH ONE, at 600 m: out; free fall; Space at ~350 m opens it; D turns it; down on foot
await p.evaluate(() => { window.__oth.fuel.chutes = 1 })
let h0 = await p.evaluate(() => window.__oth.plane.heading)
await key('KeyF'); await p.evaluate(() => { window.__oth.plane.pilot = null })
await sleep(500)
s = await state()
check(!s.flying && s.chute?.phase === 'fall', 'with one: F — out of the door, falling', JSON.stringify(s.chute))
check(s.chutes === 0, 'the parachute used up', `${s.chutes}`)
await sleep(1200); await shot('fall')
let opened = false, turned = null, shotHang = false, target = null
const r1 = await ride(120000, async (st) => {
  const c = st.chute
  if (c && c.phase === 'fall' && c.agl < 380 && !opened) { opened = true; await key('Space', 200) }
  if (c && c.phase === 'canopy' && turned === null) { turned = c.h; await p.keyboard.down('KeyD'); await sleep(2000); await p.keyboard.up('KeyD'); const c2 = await C(); turned = c2 ? turned - c2.h : null }
  // then STEERED TO A POINT ~150 m off to the left ahead: toward it, a spiral over it to lose the height
  if (c && c.phase === 'canopy' && turned !== null && !target) {
    target = await p.evaluate(() => {
      const o = window.__oth, c = o.fuel.chute(), h = c.h + 0.9, tx = c.x - Math.sin(h) * 150, tz = c.z - Math.cos(h) * 150
      const K = o.fuel.chuteKeys
      const go = () => {
        const c = o.fuel.chute()
        K.delete('KeyA'); K.delete('KeyD'); K.delete('KeyW'); K.delete('KeyS')
        if (!c) return
        const dx = tx - c.x, dz = tz - c.z, d = Math.hypot(dx, dz)
        let e = Math.atan2(-dx, -dz) - c.h; e = Math.atan2(Math.sin(e), Math.cos(e))
        // (far for the height left: straight at it; near: circle it — tighter the lower)
        if (d > 25 && d > c.agl * 0.35) { if (e > 0.08) K.add('KeyA'); else if (e < -0.08) K.add('KeyD') }
        else if (c.agl > 14) { K.add(e > 0 ? 'KeyA' : 'KeyD') }
        else if (d > 6) { if (e > 0.08) K.add('KeyA'); else if (e < -0.08) K.add('KeyD') }
        requestAnimationFrame(go)
      }
      go()
      return { x: tx, z: tz }
    })
  }
  if (c && c.phase === 'canopy' && !shotHang) { shotHang = true; await shot('canopy') }
  if (c && c.agl < 12 && !st.shotLow) { st.shotLow = true; await shot('landing') }
})
check(r1.fallClip && r1.pack, 'falling: the fall\'s clip, the pack on his back')
check(r1.maxV > 35 && r1.maxV < 56, 'free fall at most ~50 m/s', `${r1.maxV.toFixed(1)} m/s`)
check(r1.openAgl !== null && r1.openAgl > 250, 'Space opened it where he was', `${r1.openAgl?.toFixed(0)} m up`)
check(r1.rig && r1.hangClip, 'the canopy drawn, the hang\'s clip')
check(turned !== null && turned > 0.6, 'D turns it right', `${turned?.toFixed(2)} rad in 2 s`)
s = await state()
check(s.onFoot && !s.flying && !s.chute, 'down: on foot', `${(r1.ms / 1000).toFixed(0)} s`)
const down1 = await p.evaluate(() => { const o = window.__oth, h = o.hero; return { y: h.pos.y, g: o.world.map.height(h.pos.x, h.pos.z), state: h.state, down: h.isDown } })
check(Math.abs(down1.y - down1.g) < 1.5 && !down1.down, 'stood on the ground, not hurt', JSON.stringify(down1))
const miss = target ? await p.evaluate((t) => { const h = window.__oth.hero.pos; return Math.hypot(h.x - t.x, h.z - t.z) }, target) : null
check(miss !== null && miss < 30, 'steered to a point ~150 m off: landed within 30 m of it', miss === null ? 'never steered' : `${miss.toFixed(1)} m off`)
await sleep(1500); await shot('landed')
await sleep(6000)
const pl1 = await p.evaluate(() => { const o = window.__oth, s = o.plane.sim; return { agl: s.p.y - o.world.map.height(s.p.x, s.p.z), grounded: s.grounded, flying: o.plane.flying } })
check(!pl1.flying, 'the plane flew on without anyone — down somewhere', JSON.stringify(pl1))

// 4 · OPENED BY ITSELF at 150 m (no Space); the companion beside you jumps too
await p.evaluate(() => { window.__oth.plane.reset() })
await sleep(1500)
// (on foot by the plane's door — far from where he landed: he comes along — then in)
await p.evaluate(() => { const o = window.__oth, d = o.plane.doorOutside(); o.hero.appear(d.x - 3, d.z - 3, 0); o.footCam() })
await sleep(5000)
await p.evaluate(() => { const o = window.__oth; if (!o.flying) o.boardPlane() })
// (he walks to the plane's right door and climbs in — up to 60 s)
let comp = null
for (let i = 0; i < 120; i++) { await sleep(500); comp = (await state()).comp; if (comp?.mode === 'passenger') break }
check(comp?.mode === 'passenger', 'the companion climbed into the co-pilot\'s seat', comp?.mode)
await p.evaluate(() => { window.__oth.fuel.chutes = 1 })
await fly(450)
await key('KeyF'); await p.evaluate(() => { window.__oth.plane.pilot = null })
await sleep(600)
s = await state()
check(s.comp?.mode === 'chute', 'the companion jumped with you', s.comp?.mode)
const r2 = await ride(120000, async (st) => { if (st.comp?.chute && st.comp.chute.phase === 'canopy' && !st.c2) { st.c2 = true } })
check(r2.openAgl !== null && r2.openAgl <= 152 && r2.openAgl > 100, 'opened by itself at ~150 m', `${r2.openAgl?.toFixed(0)} m`)
check(r2.compOpen, 'his canopy opened too')
const down2 = await p.evaluate(() => window.__oth.hero.isDown)
check(!down2, 'opened by itself: landed unhurt')
for (let i = 0; i < 60; i++) { await sleep(500); s = await state(); if (s.comp?.mode !== 'chute') break }
await sleep(2000)
s = await state()
const dComp = s.comp ? Math.hypot(s.comp.x - (await p.evaluate(() => window.__oth.hero.pos.x)), s.comp.z - (await p.evaluate(() => window.__oth.hero.pos.z))) : Infinity
check(s.comp?.mode !== 'chute' && dComp < 60, 'he landed near you, on foot', `${s.comp?.mode}, ${dComp.toFixed(0)} m away ${JSON.stringify(s.comp)} ${JSON.stringify(await p.evaluate(() => ({ clip: window.__oth.companion?.hero.playing, st: window.__oth.companion?.hero.state })))}`)
await shot('companion_landed')

// 5 · TOO LOW: out at 30 m — no time to open: down hard
await p.evaluate(() => { window.__oth.plane.reset() })
await sleep(1500)
await p.evaluate(() => { window.__oth.fuel.chutes = 1 })
await fly(30)
await key('KeyF'); await p.evaluate(() => { window.__oth.plane.pilot = null })
const r3 = await ride(20000)
console.log('  too low:', JSON.stringify({ openAgl: r3.openAgl, maxV: r3.maxV, phases: [...r3.phases], last: r3.last }))
const hurt = await p.evaluate(() => ({ down: window.__oth.hero.isDown, toast: document.querySelector('.oth-toast')?.textContent ?? '' }))
check(hurt.down || /hard/i.test(hurt.toast), 'jumped too low: down hard', `${hurt.toast}`)

check(errs.length === 0, 'no page errors', errs.slice(0, 3).join(' | '))
console.log(ok ? '\nALL PASS' : '\nSOME FAILED')
await b.close()
process.exit(ok ? 0 : 1)
