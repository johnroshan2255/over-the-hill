// solorace.mjs [outDir] — THE SOLO TIME RACE (SoloRace.ts — 2026-12-06), played in a browser, every step checked:
//   1 THE OFFER comes by itself while we drive (its wait brought forward): the card — "Time race · to <place> · <km>",
//     the pay and the time, Accept / Decline, the offer's 20 s
//   2 N DECLINES: the card goes, nothing paid, nothing set
//   3 ANOTHER, Y ACCEPTS: the clock runs from the time allowed; the GPS's waypoint is the place; its diamond on the map;
//     the mark on the screen
//   4 THE PAUSE MENU stops the clock
//   5 DRIVEN THERE by the autopilot, in time: "Made it!", the pay into the purse, the GPS given back
//   6 OUT OF TIME: another accepted and its clock run down — "Out of time", no pay, the GPS given back
//   7 AN OFFER LEFT UNANSWERED goes by itself
// (needs a dev server — PORT, 5200 — ?save=0: the journey is never written)   env: TIER (low)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const dir = process.argv[2] || 'vg/solorace'
fs.mkdirSync(dir, { recursive: true })
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (c, w) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${w}`); if (!c) ok = false; return c }
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 600000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--mute-audio', '--window-size=1280,720', '--disable-background-timer-throttling'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
const errs = []
p.on('pageerror', (e) => { if (!/AudioContext/.test(e.message)) errs.push(e.message) })
await p.goto(`http://localhost:${process.env.PORT || 5200}/?tier=${process.env.TIER || 'low'}&dpr=fixed&time=0&hour=12&weather=clear&sound=0&save=0&tips=0&tour=0`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready, { timeout: 240000, polling: 500 })
// (on the start's road — a new game begins on the ridge's knoll (start.ts, since 2026-12-09), off every road: a route from
//  there opens with a slow leg down off it, and every race's average fell under the race's floor — nothing offered there;
//  in play the offers wait till you're on a road)
await p.evaluate(() => { const o = window.__oth, m = o.world.map, P = o.car.pos; let best = null, bd = 1e9; for (const L of m.meta.trails.lines) for (const [x, z] of L) { const d = Math.hypot(x - P.x, z - P.z); if (d > 150 && d < bd) { bd = d; best = [x, z] } } o.car.physics.follow(best[0], best[1]); o.car.placeAt(best[0], best[1], 0) })
await sleep(3000)
const st = () => p.evaluate(() => { const s = window.__oth.soloRace.state; return s ? { ...s } : null })
const card = () => p.evaluate(() => { const c = [...document.querySelectorAll('.oth-event:not(.oth-pump)')].find((e) => e.classList.contains('on')); return c ? { title: c.querySelector('b').textContent, where: c.querySelector('small').textContent, line: c.querySelector('span').textContent, clock: c.querySelector('em').textContent, offer: c.classList.contains('offer') } : null })
const coins = () => p.evaluate(() => window.__oth.coins)
const wp = () => p.evaluate(() => window.__oth.guide?.waypoint?.name ?? null)
const splash = () => p.evaluate(() => { const s = document.querySelector('.oth-event-splash.on'); return s ? s.textContent : null })
const soon = (s = 1) => p.evaluate((s) => { window.__oth.soloRace.wait = s }, s)
const hasGuide = await p.evaluate(() => 'guide' in window.__oth)

// ---- 1 the offer by itself
console.log('— 1 · the offer comes by itself —')
check((await st()) === null, 'nothing offered at the start')
await soon(1)
await p.waitForFunction(() => window.__oth.soloRace.state?.phase === 'offer', { timeout: 30000, polling: 200 }).catch(() => {})
// (the card is drawn the frame after the offer's made)
await p.waitForFunction(() => document.querySelector('.oth-event.oth-solo')?.classList.contains('on'), { timeout: 3000, polling: 50 }).catch(() => {})
let s = await st(), c = await card()
check(s?.phase === 'offer', `offered: to ${s?.to} — ${Math.round(s?.road ?? 0)} m of road, ${s?.limit} s, +${s?.pay} ◆`)
check(!!c && c.offer && ['Sprint', 'Time race', 'Long race'].includes(c.title) && /^to .+ · [\d.]+ (km|m)$/.test(c.where) && /accept\?$/.test(c.line), `the card: "${c?.title}" / "${c?.where}" / "${c?.line}" / ${c?.clock}`)
await p.screenshot({ path: `${dir}/1_offer.png` })
// ---- 2 N declines
console.log('— 2 · N declines —')
const coins0 = await coins()
await p.keyboard.press('KeyN')
await sleep(400)
check((await st()) === null && !(await card()), 'N: the card goes')
check((await p.evaluate(() => window.__oth.soloRace.last)) === 'declined' && (await coins()) === coins0, 'declined — nothing paid')
// ---- 3 another, Y accepts
// (from a new game's start one or two places fit a race — the one just offered may be offered again here: its `lastTo`
//  cleared each time the harness asks)
console.log('— 3 · another, Y accepts —')
const offered = await p.evaluate(() => { window.__oth.soloRace.lastTo = ''; return window.__oth.soloRace.offer() })
s = await st()
check(offered && s?.phase === 'offer', `another offered: to ${s?.to}, ${Math.round(s?.road ?? 0)} m, ${s?.limit} s, +${s?.pay} ◆`)
await p.keyboard.press('KeyY')
await sleep(1500)
s = await st(); c = await card()
check(s?.phase === 'run' && s.left < s.limit && s.left > s.limit - 3, `Y: it runs — ${s?.left.toFixed(1)} s of ${s?.limit} left`)
check(!!c && !c.offer && /to go · \+\d+ ◆$/.test(c.line), `the card: "${c?.line}" / ${c?.clock}`)
if (hasGuide) check((await wp()) === `Time race · ${s?.to}`, `the GPS's waypoint: ${await wp()}`)
const marks = await p.evaluate(() => { const o = []; window.__oth.soloRace.marks(o); return o.map((m) => m.name) })
check(marks.includes(`Time race · ${s?.to}`), `on the map: ${marks.join(', ')}`)
check(await p.evaluate(() => document.querySelector('.oth-event-mark')?.classList.contains('on')), 'the mark on the screen')
await sleep(1500)
await p.screenshot({ path: `${dir}/3_run.png` })
// ---- 4 the pause menu stops the clock
console.log('— 4 · the pause menu stops the clock —')
await p.keyboard.press('Escape')
await sleep(600)
const l0 = (await st()).left
await sleep(3000)
const l1 = (await st()).left
await p.keyboard.press('Escape')
await sleep(800)
check(Math.abs(l1 - l0) < 0.2, `paused 3 s: the clock ${l0.toFixed(1)} → ${l1.toFixed(1)} s`)
// ---- 5 driven there by the autopilot
console.log('— 5 · driven there by the autopilot —')
const pay = s.pay, c5 = await coins()
await p.keyboard.press('KeyO')
const t0 = Date.now()
let last = null
for (;;) {
  await sleep(3000)
  const q = await p.evaluate(() => ({ s: window.__oth.soloRace.state, last: window.__oth.soloRace.last, x: window.__oth.car.pos.x, z: window.__oth.car.pos.z, kmh: window.__oth.car.speedKmh, ap: window.__oth.autopilot?.on }))
  if (!q.s) { last = q.last; break }
  console.log(`  ${String(Math.round((Date.now() - t0) / 1000)).padStart(3)} s  ${q.s.left.toFixed(0)} s left, ${Math.round(Math.hypot(q.s.x - q.x, q.s.z - q.z))} m off, ${Math.round(q.kmh)} km/h${q.ap ? '' : ' (autopilot off)'}`)
  if (!q.ap) await p.keyboard.press('KeyO')
  if (Date.now() - t0 > 600000) break
}
const sp = await splash()
await p.screenshot({ path: `${dir}/5_end.png` })
check(last === 'won', `there in time (${last})`)
// (the purse: the race's pay — and any place found on the way, 60 ◆ each: journal.ts REWARD)
const got = (await coins()) - c5
check(last !== 'won' || (got >= pay && (got - pay) % 30 === 0 && /Made it!\+\d+ ◆/.test(sp ?? '')), `"${sp}" — the purse ${c5} → ${await coins()} (the race's +${pay}${got > pay ? `, +${got - pay} found on the way` : ''})`)
if (hasGuide) check((await wp()) === null || !(await wp()).startsWith('Time race'), `the GPS given back (${await wp()})`)
await p.keyboard.press('KeyO').catch(() => {})
// ---- 6 out of time
console.log('— 6 · out of time —')
await sleep(4500)
check(await p.evaluate(() => { window.__oth.soloRace.lastTo = ''; return window.__oth.soloRace.offer() }), 'another offered')
await p.keyboard.press('KeyY')
await sleep(500)
const c6 = await coins()
await p.evaluate(() => { const r = window.__oth.soloRace.run; if (r) r.left = 2 })
await sleep(3500)
const sp6 = await splash()
check((await p.evaluate(() => window.__oth.soloRace.last)) === 'late' && (await st()) === null, 'its clock ran down: over')
check(/Out of time/.test(sp6 ?? '') && (await coins()) === c6, `"${sp6}" — nothing paid`)
if (hasGuide) check(!(await wp())?.startsWith('Time race'), `the GPS given back (${await wp()})`)
// ---- 7 an offer left unanswered
console.log('— 7 · an offer left unanswered —')
await sleep(4000)
check(await p.evaluate(() => { window.__oth.soloRace.lastTo = ''; return window.__oth.soloRace.offer() }), 'another offered')
await p.evaluate(() => { const r = window.__oth.soloRace.run; if (r) r.left = 1 })
await sleep(2000)
check((await p.evaluate(() => window.__oth.soloRace.last)) === 'lapsed' && !(await card()), 'unanswered: it goes by itself')
// ---- 8 THE FIRST TOWER'S (2026-12-25): never on foot — down the tower and back at the wheel, a few seconds later, a short one
console.log('— 8 · the first tower —')
await p.evaluate(() => { const o = window.__oth; o.regions.unlocked.clear(); o.regions.own?.clear?.(); o.soloRace.lastTo = ''; o.car.sim?.setHandbrake?.(true) })
await p.keyboard.press('KeyF'); await sleep(3500)
check(await p.evaluate(() => { const o = window.__oth; o.regions.unlock(0, true); return o.regions.unlocked.size === 1 && o.soloRace.wait <= 3 }), 'the first tower surveyed, on foot')
await sleep(6000)
check((await st()) === null, 'on foot: nothing offered')
await p.keyboard.press('KeyF')
await p.waitForFunction(() => document.querySelector('.oth-event.oth-solo.on'), { timeout: 30000, polling: 100 }).catch(() => {})
s = await st(); c = await card()
check(s?.phase === 'offer' && c?.title === 'Your first race' && s.left > 30, `back at the wheel: "${c?.title}" ${c?.where} · ${s?.limit} s, +${s?.pay} ◆`)
await p.screenshot({ path: `${dir}/8_first.png` })
check(errs.length === 0, errs.length ? `page errors: ${errs.slice(0, 3).join(' | ')}` : 'no page errors')
await b.close()
console.log(ok ? 'the solo time race: all good' : 'the solo time race: FAILED')
process.exit(ok ? 0 : 1)
