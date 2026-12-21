// snowpatch.mjs — THE SNOW PATCH (2026-12-20, SnowPatch.ts): a new game; the fall and the mound 8 m ahead of the car;
// driven into, stopped in it, backed out: the grooves. Shots to OUT (a dev server — PORT, 5200).
import puppeteer from 'puppeteer-core'
const PORT = process.env.PORT || 5200, OUT = process.argv[2] || '.'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--window-size=1600,900', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await b.newPage()
await p.setViewport({ width: 1600, height: 900 })
const errs = []
p.on('pageerror', (e) => { if (!/AudioContext/.test(e.message)) errs.push(e.message) })
p.on('console', (m) => { const t = m.text(); if (m.type() === 'error' && /shader|glsl|ERROR|compile/i.test(t)) errs.push(t.slice(0, 600)) })
await p.evaluateOnNewDocument(() => { if (!sessionStorage.getItem('t.s')) { sessionStorage.setItem('t.s', '1'); localStorage.setItem('oth.tour', '1'); localStorage.setItem('oth.howto', '1'); sessionStorage.setItem('overhill.erase', '1') } })
await p.goto(`http://localhost:${PORT}/?sound=0&solorace=0&hour=${process.env.HOUR || 9}`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready && window.__oth.car?.sim && performance.getEntriesByName('oth:shown').length, { timeout: 600000, polling: 500 })
await sleep(3000)
// (the first game's DRIVING card: GOT IT, by its text)
await p.evaluate(() => { for (const el of document.querySelectorAll('button, a, div, span')) if (/^\s*got it\s*$/i.test(el.textContent || '') && !el.children.length) el.click() })
await sleep(800)
// (the HUD hidden for the shots: everything but the canvas and what holds it)
await p.evaluate(() => { const c = document.querySelector('canvas'); for (const el of document.body.querySelectorAll('*')) if (el !== c && !el.contains(c)) el.style.visibility = 'hidden' })
await sleep(1500)
const st = () => p.evaluate(() => { const o = window.__oth, s = o.snowPatch, c = o.car.root.position; return { patch: s ? [s.cx.toFixed(1), s.cz.toFixed(1)] : null, car: [c.x.toFixed(1), c.z.toFixed(1)], kmh: Math.round(o.car.sim.speed * 3.6), snowOnCar: s?.carSnow ? +s.carSnow.cover.toFixed(2) : 0 } })
console.log('start', JSON.stringify(await st()))
await p.screenshot({ path: `${OUT}/snow1_start.png` })
// (driven by its controls each step — the keys need the page focused: throttle T for the phase)
await p.evaluate(() => { const o = window.__oth, sim = o.car.sim; window.__T = 0; if (!sim.__s0) sim.__s0 = sim.step.bind(sim); sim.step = (dt) => { sim.controls.throttle = window.__T; sim.controls.steer = 0; sim.controls.handbrake = !!window.__B; sim.__s0(dt) } })
const drive = async (T, ms) => { await p.evaluate((T) => { window.__T = T }, T); await sleep(ms); await p.evaluate(() => { window.__T = 0 }) }
// (slow: in at a walk, then the brake held)
await drive(Number(process.env.THR || 0.2), Number(process.env.FWD || 1500))
await p.evaluate(() => { window.__B = true }); await sleep(Number(process.env.STAY || 2500))
// (from above and beside for the car's top: the chase camera held there while the shot is taken)
await p.evaluate((P, O, D) => { const c = window.__oth.chase; c.pitch = P; c.orbit = O; c.dist = D }, Number(process.env.CAMP || 0.75), Number(process.env.CAMO || 2.4), Number(process.env.CAMD || 7)); await sleep(300)
await p.screenshot({ path: `${OUT}/snow2b_top.png` })
console.log('tracks', JSON.stringify(await p.evaluate(() => { const m = window.__oth.parts?.().tracks; const g = m.geometry, a = g.getAttribute('aS').array, n = g.instanceCount, s = window.__oth.snowPatch; let inside = 0; for (let i = 0; i < n; i++) if (Math.hypot(a[i*4] - s.cx, a[i*4+2] - s.cz) < 6) inside++; return { n, inside, vis: m.visible } })))
await sleep(200)
await p.screenshot({ path: `${OUT}/snow2c_notracks.png` })
if (process.env.PROBE) console.log('probe', JSON.stringify(await p.evaluate(() => {
  const o = window.__oth, s = o.snowPatch, car = o.car, q = car.root.quaternion, P = car.root.position, m = car.model
  const [hx, , hz] = m.wheelPos[2], N = 141, D = 13 / 140
  const fz = { x: 2 * (q.x * q.z + q.w * q.y), z: 1 - 2 * (q.x * q.x + q.y * q.y) }, fx = { x: 1 - 2 * (q.y * q.y + q.z * q.z), z: 2 * (q.x * q.z - q.w * q.y) }
  const at = (x, z) => { const i = Math.round((x - s.ox) / D), j = Math.round((z - s.oz) / D); const k = j * N + i; return [+(s.dep[k] * 100).toFixed(1), s.cap[k] < 1e3 ? +(s.cap[k] * 100).toFixed(1) : -1, +(s.berm[k] * 100).toFixed(1)] }
  const out = []
  for (let a = 1.0; a <= 2.0; a += 0.06) { const row = []; for (let l = -0.5; l <= 0.5; l += 0.07) { const x = P.x + fx.x * (hx + l) + fz.x * (hz + a), z = P.z + fx.z * (hx + l) + fz.z * (hz + a); row.push(Math.round(at(x, z)[0])) } out.push(row.join(' ')) }
  return { wheel: m.wheelPos[2], r: m.wheelRadius, along: out }
})))
await p.evaluate(() => { const c = window.__oth.chase; c.pitch = 0.22; c.orbit = 0; c.dist = 9 })
console.log('in it', JSON.stringify(await st()))
await p.screenshot({ path: `${OUT}/snow2_in.png` })
await p.evaluate(() => { window.__B = false }); await drive(-Number(process.env.RTHR || 0.4), Number(process.env.BACK || 3500)); await p.evaluate(() => { window.__B = true }); await sleep(3000)
console.log('backed', JSON.stringify(await st()))
await p.screenshot({ path: `${OUT}/snow3_out.png` })
console.log(errs.length ? 'ERRORS ' + errs.slice(0, 3).join(' | ') : 'no page errors')
await b.close()
