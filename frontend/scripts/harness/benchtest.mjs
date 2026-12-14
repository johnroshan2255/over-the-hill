// BENCHES (Benches.ts — 2026-12-14): every seat counted (viewpoints, camps, shelters); on foot by a viewpoint's bench
// the button up; E → glide, sit_down, sit_rest; W → sit_up, then walking again where he stood. Shots of each.
//   node scripts/harness/benchtest.mjs   (PORT=5201)  →  benchshots/*.png
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const BASE = `http://localhost:${process.env.PORT || 5201}`, OUT = 'benchshots'
fs.mkdirSync(OUT, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'), headless: 'new', protocolTimeout: 600000, args: [`--use-angle=${process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'}`, '--ignore-gpu-blocklist', '--window-size=1280,720', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
const errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 300)))
await p.goto(`${BASE}/?save=0&tier=ultra&hour=12&weather=clear&intro=0&tour=0&companion=off&solorace=0${process.env.QS || ''}`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready, { timeout: 240000, polling: 300 })
await sleep(3000)
let fail = 0
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++ }
const info = await p.evaluate(() => {
  const o = window.__oth, S = o.world.landmarks.seats, L = o.world.landmarks.list
  const by = {}
  for (const l of L) { const n = S.filter((s) => Math.hypot(s.x - l.x, s.z - l.z) < 14).length; if (n) by[l.kind] = (by[l.kind] || 0) + 1 }
  const views = L.filter((l) => l.kind === 'view'), camps = L.filter((l) => l.kind === 'camp')
  const bare = [...views, ...camps].filter((l) => !S.some((s) => Math.hypot(s.x - l.x, s.z - l.z) < 14)).map((l) => l.name)
  return { seats: S.length, by, views: views.length, camps: camps.length, bare }
})
console.log('seats', info.seats, 'places with seats by kind', JSON.stringify(info.by), 'views', info.views, 'camps', info.camps)
ok(info.bare.length === 0, `every viewpoint and camp has a seat (${info.bare.length} without: ${info.bare.slice(0, 6).join(', ')})`)
const KIND = process.env.KIND || 'view'
// on foot, set down 3 m in front of a seat's place, facing it
await p.evaluate(() => window.__oth.foot())
await p.waitForFunction(() => window.__oth.onFoot && window.__oth.hero.state === 'move', { timeout: 20000 })
await sleep(1500)
const seat = await p.evaluate((KIND) => {
  const o = window.__oth, S = o.world.landmarks.seats, L = o.world.landmarks.list
  // (KIND=lookout: an outland lookout's bench — a seat no landmark is by — Wonders.bench)
  const l = KIND === 'lookout' ? { name: 'a lookout' } : L.find((l) => l.kind === KIND && S.some((s) => Math.hypot(s.x - l.x, s.z - l.z) < 14))
  const s = KIND === 'lookout' ? S.find((s) => !L.some((l) => Math.hypot(s.x - l.x, s.z - l.z) < 14)) : S.find((s) => Math.hypot(s.x - l.x, s.z - l.z) < 14)
  const x = s.x + Math.sin(s.h) * 1.4, z = s.z + Math.cos(s.h) * 1.4
  o.hero.appear(x, z, s.h)   // (he faces (−sin h, −cos h): toward the seat
  o.footCam?.()
  return { name: l.name, ...s }
}, KIND)
console.log('at', seat.name, JSON.stringify(seat))
await sleep(6000)
const st0 = await p.evaluate(() => window.__oth.benches.state)
ok(st0.at, `the button is up by the ${KIND}'s seat`)
ok(await p.evaluate(() => document.querySelectorAll('.oth-crate-btn.on').length > 0 && [...document.querySelectorAll('.oth-crate-btn.on')].some((e) => /Sit/.test(e.textContent))), 'a SIT button shows')
await p.screenshot({ path: `${OUT}/${KIND}-0-button.png` })
await p.keyboard.press('KeyE')
await sleep(900)
await p.screenshot({ path: `${OUT}/${KIND}-1-sitting.png` })
await sleep(2200)
const st1 = await p.evaluate(() => ({ ...window.__oth.benches.state, playing: window.__oth.hero.playing, pos: [window.__oth.hero.pos.x, window.__oth.hero.pos.y, window.__oth.hero.pos.z] }))
ok(st1.phase === 'rest' && st1.playing === 'sit_rest', `sat and resting (${st1.phase}, ${st1.playing})`)
// the hips on the seat
const hips = await p.evaluate(() => { const v = new (window.__oth.hero.pos.constructor)(); window.__oth.hero.jointAt('Hips', v); return [v.x, v.y, v.z] })
const back = Math.hypot(hips[0], hips[2])
ok(back > 0.1 && back < 0.4 && hips[1] > 0.45 && hips[1] < 0.68, `the hips on the seat, in his own space (${back.toFixed(2)} m back, ${hips[1].toFixed(2)} m up — the seat's top 0.45)`)
// the camera round to look at him from the front
await sleep(1500)
await p.screenshot({ path: `${OUT}/${KIND}-2-resting.png` })
ok(await p.evaluate(() => [...document.querySelectorAll('.oth-crate-btn.on')].some((e) => /Stand/.test(e.textContent))), 'a STAND UP button shows')
await p.keyboard.down('KeyW'); await sleep(120); await p.keyboard.up('KeyW')
await sleep(700)
await p.screenshot({ path: `${OUT}/${KIND}-3-standing.png` })
await sleep(1500)
const st2 = await p.evaluate(() => ({ ...window.__oth.benches.state, state: window.__oth.hero.state, cut: window.__oth.cut, pos: [window.__oth.hero.pos.x, window.__oth.hero.pos.z] }))
ok(st2.phase === null && st2.state === 'move' && !st2.cut, `stood and free (${st2.phase}, ${st2.state}, cut ${st2.cut})`)
// (the keys go the camera's way — it may face him, the bench behind: W, then S, the farther counted)
let moved = 0
for (const k of ['KeyW', 'KeyS']) { const a = await p.evaluate(() => [window.__oth.hero.pos.x, window.__oth.hero.pos.z]); await p.keyboard.down(k); await sleep(1500); await p.keyboard.up(k); await sleep(300); moved = Math.max(moved, await p.evaluate((a) => Math.hypot(window.__oth.hero.pos.x - a[0], window.__oth.hero.pos.z - a[1]), a)) }
ok(moved > 1.0, `walks off again (${moved.toFixed(1)} m)`)
// THE COST: the scan forced every call (it runs 5 a second) — µs a call
const us = await p.evaluate(() => { const B = window.__oth.benches, t = performance.now(); for (let i = 0; i < 20000; i++) { B.scanT = 0; B.update(0) } return ((performance.now() - t) / 20000) * 1000 })
console.log(`the seat scan: ${us.toFixed(2)} µs a call (5 a second)`)
ok(errs.length === 0, `no page errors ${errs.join(' | ')}`)
console.log(fail ? `${fail} FAILED` : 'ALL PASS')
await b.close()
process.exit(fail ? 1 : 0)
