// introcheck.mjs — A NEW GAME's FIRST MINUTE (2026-12-09 — docs/PLAN_intro.md): the opening film and the helper, as a
// player meets them.
//   1  NEW GAME: the film plays (the HUD away, the world drawn), a key says how to skip, HOLDING Space skips it —
//      play's first view (the knoll's, held), the HUD back
//   2  HANK on the radio, his lines one by one; each CHECKLIST done the way a player would — the mouse moved each way
//      and its wheel, W / A / D / S held and pressed, Tab twice — every item ticked, the list away, the next line;
//      the game NEVER held back (W drives while the first list is up); the quest given (the quest line fresh)
//   3  the game CONTINUED (the page again, the save kept): no film, no helper
// Shots of each moment into <out> (default ./introcheck).        (a dev server — PORT, 5200)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
import path from 'node:path'
const OUT = process.argv[2] || 'introcheck'
fs.mkdirSync(OUT, { recursive: true })
const PORT = process.env.PORT || 5200
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (c, w) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${w}`); if (!c) ok = false; return c }
const b = await puppeteer.launch({ executablePath: process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'), headless: 'new', protocolTimeout: 600000, args: [`--use-angle=${process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'}`, '--ignore-gpu-blocklist', '--mute-audio', '--disable-background-timer-throttling'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
const errs = []
p.on('pageerror', (e) => { if (!/AudioContext/.test(e.message)) errs.push(e.message) })
// (a NEW GAME pressed on the title — save.ts requestErase — once: the reload in 3 continues it)
await p.evaluateOnNewDocument(() => { if (!sessionStorage.getItem('t.seeded')) { sessionStorage.setItem('t.seeded', '1'); sessionStorage.setItem('overhill.erase', '1') } })
const shot = (n) => p.screenshot({ path: path.join(OUT, `${n}.png`) })
const URL = `http://localhost:${PORT}/?sound=0&solorace=0&intro=1&tier=${process.env.TIER || 'medium'}`
await p.goto(URL, { waitUntil: 'load' })

// ---- 1 THE FILM
await p.waitForFunction(() => window.__oth?.ready && window.__oth.car?.sim, { timeout: 600000, polling: 300 })
const f0 = await p.evaluate(() => ({ on: window.__oth.intro.on, t: window.__oth.intro.t, hud: !document.body.classList.contains('oth-film') }))
check(f0.on && !f0.hud, `a new game: the film plays, the HUD away (t ${f0.t.toFixed(1)} s)`)
await p.waitForFunction(() => window.__oth.intro.t > 11, { timeout: 60000, polling: 200 })
await shot('1_film')
// ---- 1b ITS NEW SHOTS (2026-12-10): the island and the car up to its top, the rain drive from the driver's eyes, the
//      plane — each second asked for (the clock held), then the film let run from the rain: the skip below is from
//      there, the hardest place to put the game back from (its shower, the lens, the driver in the film's car)
{
  const at = async (t) => { await p.evaluate((t) => { window.__oth.intro.paused = true; window.__oth.intro.seek(t) }, t); await sleep(500); return p.evaluate(() => { const i = window.__oth.intro, o = window.__oth; return { car: i.car, friends: i.friends, rope: i.rope, drivers: i.drivers, plane: i.plane, rain: i.rain, fpp: i.fpp, wipers: i.wipers, exp: i.exp, cam: o.camera.position.toArray(), lake: o.map.meta.water.lake } }) }
  const isleD = (c) => Math.hypot(c[0] + 380, c[2] + 1528)
  const a = await at(27.5), c = await at(34.5), e = await at(43.7)
  check(!!a.car && isleD(a.car) < 190 && !!c.car && isleD(c.car) < 190, `the island: the car on its roads (${a.car ? isleD(a.car).toFixed(0) : '—'} m, ${c.car ? isleD(c.car).toFixed(0) : '—'} m from its middle)`)
  check(!!e.car && Math.hypot(e.car[0] + 334, e.car[2] + 1587) < 9 && Math.abs(e.car[1] - (e.lake.level + 36)) < 1.5, `… and stopped on its top (${e.car ? Math.hypot(e.car[0] + 334, e.car[2] + 1587).toFixed(1) : '—'} m from the plate's middle, ${e.car ? (e.car[1] - e.lake.level).toFixed(1) : '—'} m over the lake)`)
  await shot('1b_top')
  // (co-op's shots: three friends' cars with ours — in convoy, on the climb, on the top; then the tow)
  const near = (m, car) => m.friends.length === 3 && m.friends.every((f) => Math.hypot(f[0] - car[0], f[2] - car[2]) < 40)
  check(near(a, a.car) && near(c, c.car) && near(e, e.car), `three friends' cars with ours: the convoy, the hill climb, the top (${[a, c, e].map((m) => m.friends.length).join(' / ')} drawn; on the top ${e.friends.map((f) => Math.hypot(f[0] - e.car[0], f[2] - e.car[2]).toFixed(0)).join(', ')} m from ours)`)
  check(!a.rope && !c.rope && !e.rope, 'no tow line in them')
  // (each at the wheel — the seated clip, his head under his car's roof: 2026-12-10 they stood up through it)
  const seated = (m) => (m.drivers ?? []).filter((d) => d && d.head[1] < d.roof - 0.15 && d.head[1] > 1.2)
  check([a, c, e].every((m) => seated(m).length === 3) && (c.drivers ?? []).some((d) => d?.seen), `a driver in each friend's car, seated (${[a, c, e].map((m) => seated(m).length).join(' / ')}; drawn on the climb: ${(c.drivers ?? []).filter((d) => d?.seen).length}; heads ${(c.drivers ?? []).map((d) => d ? d.head[1].toFixed(2) + ' / ' + d.roof.toFixed(2) : '—').join(', ')} m, under the roof)`)
  const tw = await at(47)
  check(!!tw.car && tw.friends.length === 1 && tw.rope > 3 && tw.rope < 8 && Math.hypot(tw.friends[0][0] - tw.car[0], tw.friends[0][2] - tw.car[2]) < 11, `the tow: one friend's car behind ours on ${tw.rope.toFixed(1)} m of line (${tw.friends.length ? Math.hypot(tw.friends[0][0] - tw.car[0], tw.friends[0][2] - tw.car[2]).toFixed(1) : '—'} m back)`)
  await shot('1b_tow')
  const r = await at(52.75)
  check(r.rain > 0.9 && r.fpp && r.wipers && r.exp > 1.5 && !!r.car && Math.hypot(r.cam[0] - r.car[0], r.cam[2] - r.car[2]) < 1.5, `the rain drive: raining (${r.rain.toFixed(2)}), from the driver's eyes (${r.car ? Math.hypot(r.cam[0] - r.car[0], r.cam[2] - r.car[2]).toFixed(2) : '—'} m from the car's middle), the wipers on, the lens opened ×${r.exp.toFixed(1)}`)
  await shot('1b_rain')
  const o = await at(57.25)
  check(o.rain > 0.9 && !o.fpp && !!o.car && Math.hypot(o.cam[0] - o.car[0], o.cam[2] - o.car[2]) > 8, 'then from outside, behind and above it')
  const f = await at(61.75)
  check(f.rain < 0.05 && f.exp === 1 && !f.car && !f.friends.length && !f.rope && (f.plane ? Math.abs(Math.hypot(f.plane[0] + 334, f.plane[2] + 1587) - 330) < 2 && f.plane[1] > f.lake.level + 60 : false), `the plane: dry again, the Kestrel round the island's peak (${f.plane ? (f.plane[1] - f.lake.level).toFixed(0) + ' m over the lake' : 'not drawn'})`)
  await shot('1b_plane')
  const w = await at(67.75)
  check(!w.plane && !w.car && w.rain < 0.05, 'the World Tree: no car, no plane, no rain')
  await at(52.75)
  await p.evaluate(() => { window.__oth.intro.paused = false })
  await sleep(600)
}
await p.keyboard.press('ShiftLeft')
await sleep(250)
check(await p.evaluate(() => window.__oth.intro.on), 'another key does not skip it')
{ const b = await p.evaluate(() => { const e = document.querySelector('.oth-intro-skip.on'); const r = e?.getBoundingClientRect(); return e ? { text: e.textContent, w: r.width, h: r.height, x: r.x + r.width / 2, y: r.y + r.height / 2 } : null })
  check(!!b && /Space.*Skip/i.test(b.text) && b.w > 60, `a SKIP button always there (${JSON.stringify(b?.text)}, ${b?.w.toFixed(0)}×${b?.h.toFixed(0)} px)`)
  // one click on it — CrazyGames' "one click"
  await p.mouse.click(b.x, b.y) }
await p.waitForFunction(() => !window.__oth.intro.on, { timeout: 5000, polling: 100 }).catch(() => {})
await sleep(900)
const f1 = await p.evaluate(() => ({ on: window.__oth.intro.on, hud: !document.body.classList.contains('oth-film') && !document.body.classList.contains('oth-cine-on'), veil: !!document.querySelector('.oth-intro-veil'), cam: window.__oth.camera.position.toArray(), car: window.__oth.car.pos.toArray(), hour: window.__oth.hour }))
check(!f1.on && f1.hud && !f1.veil, 'ONE CLICK on SKIP: skipped — the HUD back, the black gone')
{ const g = await p.evaluate(() => { const i = window.__oth.intro; return { rain: i.rain, exp: i.exp, weather: i.weather, seated: i.seated, plane: i.plane, car: i.car } })
  check(g.rain < 0.05 && g.exp === 1 && g.weather === 'auto' && g.seated && !g.plane && !g.car, `skipped out of the rain drive: the game's own again — dry (${g.rain.toFixed(2)}), the weather '${g.weather}', the lens ×${g.exp}, the driver in the real car`) }
const dCam = Math.hypot(f1.cam[0] - f1.car[0], f1.cam[2] - f1.car[2])
check(dCam > 18 && dCam < 32 && Math.abs(f1.hour - 6.95) < 0.1, `play's first view: the knoll's held view (the camera ${dCam.toFixed(1)} m off the car, ${f1.hour.toFixed(2)} h)`)

// ---- 2 THE HELPER
await p.waitForFunction(() => window.__oth.tour.isOpen && document.querySelector('.oth-hank.on'), { timeout: 8000, polling: 100 }).catch(() => {})
const h0 = await p.evaluate(() => window.__oth.tour.step)
check(!!h0, `Hank on the radio after the film (${JSON.stringify(h0?.say)})`)
await sleep(1500)
await shot('2_hank')
const step = () => p.evaluate(() => window.__oth.tour.step)
const waitList = async (first) => {
  for (let k = 0; k < 120; k++) { const s = await step(); if (!s) return null; if (s.list.length && s.list[0].label === first) return s; await sleep(250) }
  return null
}
const mouse = async (dx, dy) => { const x0 = 640, y0 = 360; await p.mouse.move(x0, y0); for (let k = 1; k <= 12; k++) { await p.mouse.move(x0 + (dx * k) / 12, y0 + (dy * k) / 12); await sleep(16) } await sleep(150) }
const ticked = async () => (await step())?.list.map((i) => `${i.done ? '☑' : '☐'} ${i.label}`).join(' · ')
const listGone = async () => { for (let k = 0; k < 40; k++) { const s = await step(); if (!s || !s.list.length) return true; await sleep(150) } return false }
// the LOOK list
let L = await waitList('Look left')
check(!!L, 'the LOOK list up: ' + (L?.list.map((i) => i.label).join(' · ') ?? '—'))
await shot('3_look')
// (never held back: W drives the car while the list is up)
const sp0 = await p.evaluate(() => Math.abs(window.__oth.car.sim.speed))
await p.keyboard.down('KeyW'); await sleep(1200); await p.keyboard.up('KeyW')
const sp1 = await p.evaluate(() => Math.abs(window.__oth.car.sim.speed))
check(sp1 > sp0 + 1, `the game never held back: W drives while the list is up (${sp0.toFixed(1)} → ${sp1.toFixed(1)} m/s)`)
await p.keyboard.down('KeyS'); await sleep(1500); await p.keyboard.up('KeyS')
await mouse(-220, 0); await mouse(220, 0); await mouse(220, 0); await mouse(-220, 0)
await mouse(0, -120); await mouse(0, 120); await mouse(0, 120); await mouse(0, -120)
await p.mouse.move(640, 360)
await p.mouse.wheel({ deltaY: -120 }); await sleep(200); await p.mouse.wheel({ deltaY: 120 }); await sleep(300)
console.log('   ', await ticked())
await shot('4_look_done')
check(await listGone(), 'every LOOK item ticked — the list away')
// the DRIVE list
L = await waitList('Drive')
check(!!L, 'the DRIVE list up: ' + (L?.list.map((i) => i.label).join(' · ') ?? '—'))
await shot('5_drive')
await p.keyboard.down('KeyW'); await sleep(1400); await p.keyboard.up('KeyW')
await p.keyboard.press('KeyA'); await sleep(150); await p.keyboard.press('KeyD'); await sleep(150)
await p.keyboard.down('KeyS'); await sleep(2200); await p.keyboard.up('KeyS')
console.log('   ', await ticked())
check(await listGone(), 'every DRIVE item ticked — the list away')
// the MAP list — and the quest
L = await waitList('Open the map')
check(!!L, `the MAP list up, the tower named: ${JSON.stringify(L?.say)}`)
await p.keyboard.press('Tab'); await sleep(1200)
await shot('6_map_open')
await p.keyboard.press('Tab'); await sleep(600)
console.log('   ', await ticked())
check(await listGone(), 'the map opened and closed — the list away')
await p.waitForFunction(() => !window.__oth.tour.isOpen, { timeout: 20000, polling: 200 }).catch(() => {})
await sleep(300)
await shot('7_quest')
const end = await p.evaluate(() => ({ open: window.__oth.tour.isOpen, fresh: !!document.querySelector('.oth-obj.on.fresh'), text: document.querySelector('.oth-obj b')?.textContent, mark: localStorage.getItem('oth.tour'), say: document.querySelector('.oth-hank p')?.textContent }))
check(!end.open && end.fresh && end.mark === 'done', `the quest given — "${end.say}" — the quest line: ${end.text}`)

// ---- 3 CONTINUED: no film, no helper
await sleep(2500) // (the autosave)
await p.goto(URL, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready && window.__oth.car?.sim, { timeout: 600000, polling: 300 })
await sleep(2500)
const c = await p.evaluate(() => ({ film: window.__oth.intro.on, tour: window.__oth.tour.isOpen }))
check(!c.film && !c.tour, `a CONTINUED game: no film, no helper (${JSON.stringify(c)})`)
check(errs.length === 0, `no page errors${errs.length ? ': ' + errs[0] : ''}`)
await b.close()
console.log(ok ? 'ALL PASS' : 'SOME FAILED')
process.exit(ok ? 0 : 1)
