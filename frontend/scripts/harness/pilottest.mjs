// THE HIRED PILOT (Pilot.ts, PilotFlight.ts, main.ts — docs/PLAN_pilot.md), solo: him in his chair on the home strip,
// TALK, the card, HIRE greyed without the money, hired — aboard, the take-off, the land under the flight all the way
// (the real map: never under it, never near it off a final), ASK HIM TO LAND, stopped on a strip, out, talked to again
// where he landed, a JUMP with a parachute, and plane and pilot gone home once we are 500 m off.
//   node scripts/harness/pilottest.mjs      env: GAME (http://localhost:5200), OUT (shots), PHONE=1, LEGS (2)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'
const GAME = process.env.GAME || 'http://localhost:5200', OUT = process.env.OUT || os.tmpdir(), PHONE = !!process.env.PHONE, LEGS = +(process.env.LEGS || 2), JUMP = process.env.JUMP !== '0'
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 900000, args: [`--use-angle=${process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'}`, '--mute-audio', '--disable-background-timer-throttling'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message))
if (PHONE) await p.emulate({ viewport: { width: 844, height: 390, deviceScaleFactor: 2, isMobile: true, hasTouch: true, isLandscape: true }, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36' })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let fail = 0
const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fail++ }
const shot = (n) => p.screenshot({ path: path.join(OUT, `pilot${PHONE ? '-phone' : ''}-${n}.png`) })
await p.goto(`${GAME}/?pilot=1&save=0&intro=0&tour=0&tips=0&solorace=0&sound=0&report=0&companion=off&hour=12&weather=clear${PHONE ? '&tier=low&rotate=0' : ''}`, { waitUntil: 'load' })
await p.waitForFunction(() => performance.getEntriesByName('oth:warm-done').length, { timeout: 400000, polling: 200 })
await p.evaluate(() => [...document.querySelectorAll('button.oh-item')].find((x) => /^(Play|New start|Continue)/i.test(x.textContent))?.click())
await p.waitForFunction(() => performance.getEntriesByName('oth:shown').length, { timeout: 200000, polling: 200 })
await sleep(2500)
const info = () => p.evaluate(() => { const o = window.__oth, P = o.pilot; return { ...P.info, near: P.near, aboard: P.aboard, card: P.card, btns: P.btns, coins: o.journal.coins, onFoot: o.onFoot, hero: [o.hero.pos.x, o.hero.pos.y, o.hero.pos.z].map((v) => +v.toFixed(1)), land: o.pilot.info ? +o.height(o.pilot.info.x, o.pilot.info.z).toFixed(1) : 0 } })
ok(await p.evaluate(() => window.__oth.pilot.on), 'the pilot is in the game (?pilot=1)')
await p.evaluate(() => window.__oth.foot())
await p.waitForFunction(() => window.__oth.onFoot && window.__oth.hero.state === 'move', { timeout: 20000 })
// to the home strip: he and his plane are made once we are near
await p.evaluate(() => { const o = window.__oth; o.hero.appear(5356, -1564, 0); o.footCam?.() })
await p.waitForFunction(() => window.__oth.pilot.info?.loaded && window.__oth.pilot.info.chair, { timeout: 120000, polling: 300 })
await sleep(1500)
let s = await info()
ok(s.state === 'chair' && s.phase === 'parked', `at his place: ${s.state}, his plane ${s.phase} at ${s.x}, ${s.z}`)
// in front of his chair, facing him
await p.evaluate(() => { const o = window.__oth, c = o.pilot.info.chair; o.hero.appear(c.x + Math.sin(c.a) * 2.2, c.z + Math.cos(c.a) * 2.2, c.a); o.footCam?.() })
await sleep(2500)
await shot('chair')
s = await info()
ok(s.near, 'by his chair on foot: he can be talked to')
ok(await p.evaluate(() => /talk to the pilot/i.test(document.body.innerText)), 'the screen offers TALK TO THE PILOT')
await p.evaluate(() => { window.__oth.journal.coins = 100 }); await p.keyboard.press('KeyF'); await sleep(500)
s = await info()
ok(!!s.card && /hire · 300/i.test(s.card) && s.btns[0]?.off === true, `TALK: his card, HIRE greyed with 100 ◆ — "${s.card}"`)
await p.keyboard.press('KeyY'); await sleep(1500); s = await info()
ok(!s.aboard && s.coins === 100 && s.state === 'chair', 'HIRE pressed without the money: nothing')
await p.evaluate(() => { window.__oth.journal.coins = 1000 }); await sleep(500); s = await info()
ok(s.btns[0]?.off === false, 'with 1000 ◆: HIRE lit')
await shot('card')
let lowest = Infinity, where = ''
for (let leg = 0; leg < LEGS; leg++) {
  const c0 = (await info()).coins
  if (!PHONE) await p.keyboard.press('KeyY'); else { const r = await p.evaluate(() => { const e = document.querySelector('.oth-event.on .oth-event-acts button'); const q = e.getBoundingClientRect(); return [q.x + q.width / 2, q.y + q.height / 2] }); await p.touchscreen.tap(r[0], r[1]) }
  await p.waitForFunction(() => window.__oth.pilot.aboard, { timeout: 15000, polling: 200 }).catch(() => {})
  await sleep(1500); s = await info()
  ok(s.aboard && s.coins === c0 - 300 && s.state === 'flying', `leg ${leg + 1}: HIRED — aboard, 300 ◆ paid, he is ${s.state} (${s.phase}), bound for ${s.dest}`)
  if (!s.aboard) break
  // the take-off watched as it is played, then the cruise run on
  await p.waitForFunction(() => ['climb', 'cruise'].includes(window.__oth.pilot.info.phase), { timeout: 120000, polling: 300 }).catch(() => {})
  await sleep(4000); s = await info()
  ok(['climb', 'cruise'].includes(s.phase) && s.agl > 5, `leg ${leg + 1}: off the ground — ${s.phase}, ${s.agl} m up at ${s.v} m/s`)
  if (leg === 0) await shot('climb')
  let asked = false, t = 0
  while (t < 1500) {
    await p.evaluate(() => window.__oth.pilot.skip(4)); t += 4
    await sleep(120)
    s = await info()
    if (process.env.TRACE && leg === 1) console.log(`  t ${t} ${s.phase} agl ${s.agl} v ${s.v} card ${(s.card ?? '').slice(0, 40)}`)
    if (['cruise', 'downwind', 'climb'].includes(s.phase) || s.phase === 'final') { const lim = s.phase === 'final' || s.phase === 'climb' ? -0.1 : 25; if (s.agl < lowest) { lowest = s.agl; where = `${s.phase} at ${s.x}, ${s.z}` } if (s.agl < lim) { ok(false, `leg ${leg + 1}: ${s.agl} m over the land in ${s.phase} at ${s.x}, ${s.z}`); break } }
    // (the second leg: asked to land a minute into the cruise)
    if (leg === 1 && !asked && (s.phase === 'cruise' || s.phase === 'downwind') && t > 40) { asked = true; const was = s.dest; await shot('air'); await p.keyboard.press('KeyY'); await sleep(600); const a = await info(); ok(/landing at/i.test(a.card ?? ''), `leg 2: ASK HIM TO LAND ${t} s into the flight (bound for ${was}) — "${(a.card ?? '').slice(0, 70)}"`) }
    if (s.phase === 'rollout' || s.phase === 'stopped') break
  }
  await p.waitForFunction(() => window.__oth.pilot.info.state === 'stood' && !window.__oth.pilot.info.moving, { timeout: 60000, polling: 300 }).catch(() => {})
  await sleep(1200); s = await info()
  const strip = await p.evaluate(() => { const o = window.__oth, i = o.pilot.info; let best = null; for (const l of o.world.landmarks.list) if (l.kind === 'airstrip') { const d = Math.hypot(l.x - i.x, l.z - i.z); if (!best || d < best.d) best = { name: l.name, d: Math.round(d) } } return best })
  ok(s.state === 'stood' && s.phase === 'stopped' && Math.abs(s.agl - (s.agl > 3 ? 0 : s.agl)) < 3 && strip.d < 270, `leg ${leg + 1}: landed and stopped on ${strip.name} (${strip.d} m from its middle, ${s.rounds} round${s.rounds === 1 ? '' : 's'} again), he is out and stood by his door`)
  if (leg === 1) ok(asked, 'leg 2: he was asked to land in the cruise')
  if (leg === 0) await shot('landed')
  await p.keyboard.press('KeyF')
  await p.waitForFunction(() => !window.__oth.pilot.aboard && window.__oth.onFoot && window.__oth.hero.state === 'move', { timeout: 30000, polling: 300 }).catch(() => {})
  await sleep(800); s = await info()
  ok(!s.aboard && Math.hypot(s.hero[0] - s.x, s.hero[2] - s.z) < 8, `leg ${leg + 1}: out by our door, ${Math.hypot(s.hero[0] - s.x, s.hero[2] - s.z).toFixed(1)} m from the plane`)
  // talked to again where he stands
  await p.evaluate(() => { const o = window.__oth, c = o.pilot.info.stood; o.hero.appear(c.x - 1.6, c.z, 0); o.footCam?.() }); await sleep(1500)
  await p.keyboard.press('KeyF'); await sleep(500); s = await info()
  ok(s.near && /hire · 300/i.test(s.card ?? ''), `leg ${leg + 1}: talked to again where he landed — "${s.card}"`)
}
// THE JUMP: hired again, a parachute, F in the cruise — out under it, he flies on and lands by himself
if (JUMP) {
  await p.evaluate(() => { window.__oth.journal.chutes = 1; window.__oth.journal.coins = 1000 }); await sleep(300)
  await p.keyboard.press('KeyY')
  await p.waitForFunction(() => window.__oth.pilot.aboard, { timeout: 15000, polling: 200 }).catch(() => {})
  await p.waitForFunction(() => ['cruise', 'downwind'].includes(window.__oth.pilot.info.phase), { timeout: 240000, polling: 300 }).catch(() => {})
  await sleep(1500); s = await info()
  const up = s.agl
  await p.keyboard.press('KeyF'); await sleep(2500); s = await info()
  const h = await p.evaluate(() => { const o = window.__oth; return { y: o.hero.pos.y - o.height(o.hero.pos.x, o.hero.pos.z), chutes: o.journal.chutes } })
  ok(!s.aboard && h.y > 20 && s.state === 'flying', `the JUMP at ${up.toFixed(0)} m: out of his plane (${h.y.toFixed(0)} m up, parachutes left ${h.chutes}), he flies on (${s.phase})`)
  await p.waitForFunction(() => { const o = window.__oth; return o.onFoot && o.hero.state === 'move' && o.hero.pos.y - o.height(o.hero.pos.x, o.hero.pos.z) < 1.5 }, { timeout: 240000, polling: 400 }).catch(() => {})
  s = await info()
  ok(s.onFoot && s.hero[1] - (await p.evaluate(() => { const o = window.__oth; return o.height(o.hero.pos.x, o.hero.pos.z) })) < 2, 'down under the parachute, on our feet')
  await sleep(1500); s = await info()
  ok(s.state === 'chair' || s.state === 'flying', `he and his plane meanwhile: ${s.state} (${s.phase}) — home once we are 500 m off`)
}
console.log(`the lowest over the land in flight: ${lowest.toFixed(0)} m (${where})`)
// GONE HOME: 600 m off
await p.keyboard.press('KeyN'); await sleep(300)
await p.evaluate(() => { const o = window.__oth, i = o.pilot.info; o.hero.appear(i.x + 600, i.z, 0); o.footCam?.() }); await sleep(2500)
s = await info()
ok(s.state === 'chair' && s.phase === 'parked' && Math.hypot(s.x - s.home.x, s.z - s.home.z) < 1, `600 m off, nobody aboard: plane and pilot back at his place (${s.state}, ${s.x}, ${s.z})`)
ok(errs.length === 0, `no page errors ${errs.slice(0, 3).join(' | ')}`)
console.log(fail ? 'SOME FAILED' : 'ALL PASS')
await b.close()
process.exit(fail ? 1 : 0)
