// benchall.mjs — EVERY SEAT SAT ON AND LEFT (Benches.ts — 2026-12-14): at each of the seats' places (two on a long
// bench): set down a step before it — the button up; sat (the feet on what's under them, not in it, not over it);
// stood — on what's solid there (a lookout's DECK, not the land 10 m under it), free, and able to walk off.
//   node scripts/harness/benchall.mjs   (PORT=5200, ONLY=<n> one seat)  →  benchshots/all-<n>.png of each that fails
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const BASE = `http://localhost:${process.env.PORT || 5200}`, OUT = 'benchshots'
fs.mkdirSync(OUT, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'), headless: 'new', protocolTimeout: 900000, args: [`--use-angle=${process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'}`, '--ignore-gpu-blocklist', '--window-size=1280,720', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
const errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 300)))
await p.goto(`${BASE}/?save=0&tier=low&hour=12&weather=clear&intro=0&tour=0&companion=off&solorace=0${process.env.QS || ''}`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready, { timeout: 240000, polling: 300 })
await sleep(3000)
await p.evaluate(() => window.__oth.foot())
await p.waitForFunction(() => window.__oth.onFoot && window.__oth.hero.state === 'move', { timeout: 20000 })
await sleep(1000)
let fail = 0
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; return c }
// the places: each seat's one or two (as Benches.spots)
const spots = await p.evaluate(() => {
  const o = window.__oth, out = []
  o.world.landmarks.seats.forEach((s, i) => {
    const fx = Math.sin(s.h), fz = Math.cos(s.h), off = s.half >= 0.7 ? Math.min(0.45, s.half - 0.3) : 0
    const near = o.world.landmarks.list.filter((l) => Math.hypot(l.x - s.x, l.z - s.z) < 14).sort((a, b) => Math.hypot(a.x - s.x, a.z - s.z) - Math.hypot(b.x - s.x, b.z - s.z))[0]
    for (const u of off ? [-off, off] : [0]) out.push({ i, name: near ? `${near.name} (${near.kind})` : 'a lookout', x: s.x + fz * u + fx * 0.22, z: s.z - fx * u + fz * 0.22, y: s.y - 0.45, h: s.h })
  })
  return out
})
console.log(spots.length, 'places on', new Set(spots.map((s) => s.i)).size, 'seats')
const st = () => p.evaluate(() => { const o = window.__oth, h = o.hero; return { ...o.benches.state, playing: h.playing, state: h.state, cut: o.cut, x: h.pos.x, y: h.pos.y, z: h.pos.z } })
let n = 0
for (const s of spots) {
  n++
  if (process.env.ONLY && +process.env.ONLY !== n) continue
  const tag = `${n} ${s.name} #${s.i}`
  // a step before it, facing it, on what's solid there
  const at = await p.evaluate((s) => { const o = window.__oth, x = s.x + Math.sin(s.h) * 0.8, z = s.z + Math.cos(s.h) * 0.8; o.hero.appear(x, z, s.h, undefined, s.y + 1.5); o.footCam?.(); return { y: o.hero.pos.y, g: o.world.map.height(x, z) } }, s)
  await sleep(1300)
  const up = await p.evaluate(() => window.__oth.benches.state.at)
  let good = ok(up, `${tag}: the button up (stood at ${at.y.toFixed(2)}, the land ${at.g.toFixed(2)}, the seat's feet ${s.y.toFixed(2)})`)
  if (!up) { await p.screenshot({ path: `${OUT}/all-${n}.png` }); continue }
  await p.evaluate(() => window.__oth.benches.sit())
  await p.waitForFunction(() => window.__oth.benches.state.phase === 'rest', { timeout: 8000 }).catch(() => {})
  const sat = await st()
  // (sat: the surface under his feet — from the hips down; a level bench on a side slope leaves the low end's sitter's
  //  feet up to 0.33 m over the land — Eagle Point, two lookouts: its legs are longer there, not a fault)
  const under = await p.evaluate(() => { const o = window.__oth, h = o.hero; return h.ground(h.pos.x - Math.sin(h.heading) * 0.25, h.pos.z - Math.cos(h.heading) * 0.25, h.pos.y + 0.4) })
  good = ok(sat.phase === 'rest' && sat.playing === 'sit_rest', `${tag}: sat and resting (${sat.phase}, ${sat.playing})`) && good
  good = ok(Math.abs(sat.y - under) < 0.35, `${tag}: his feet on what's under them (${(sat.y - under).toFixed(2)} m over it)`) && good
  await p.evaluate(() => window.__oth.benches.up())
  await p.waitForFunction(() => window.__oth.benches.state.phase === null, { timeout: 8000 }).catch(() => {})
  await sleep(700)
  const stood = await st()
  const solid = await p.evaluate((y) => { const o = window.__oth, h = o.hero; return h.ground(h.pos.x, h.pos.z, y + 1.2) }, s.y)
  good = ok(stood.phase === null && stood.state === 'move' && !stood.cut, `${tag}: stood and free (${stood.phase}, ${stood.state})`) && good
  good = ok(Math.abs(stood.y - solid) < 0.3 && Math.abs(stood.y - s.y) < 1.2, `${tag}: stood on what's solid there (${(stood.y - solid).toFixed(2)} m from it, ${(stood.y - s.y).toFixed(2)} m from where he sat)`) && good
  // walks off: the camera behind him, W (on), then S (back)
  await p.evaluate(() => window.__oth.footCam?.())
  let moved = 0
  for (const k of ['KeyW', 'KeyA', 'KeyD']) {
    const a = await p.evaluate(() => [window.__oth.hero.pos.x, window.__oth.hero.pos.z])
    await p.keyboard.down(k); await sleep(900); await p.keyboard.up(k); await sleep(150)
    moved = Math.max(moved, await p.evaluate((a) => Math.hypot(window.__oth.hero.pos.x - a[0], window.__oth.hero.pos.z - a[1]), a))
    if (moved > 1) break
  }
  good = ok(moved > 1, `${tag}: walks off (${moved.toFixed(1)} m)`) && good
  if (!good) await p.screenshot({ path: `${OUT}/all-${n}.png` })
}
ok(errs.length === 0, `no page errors ${errs.join(' | ')}`)
console.log(fail ? `${fail} FAILED` : 'ALL PASS')
await b.close()
process.exit(fail ? 1 : 0)
