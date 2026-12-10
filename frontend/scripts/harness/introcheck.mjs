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
const b = await puppeteer.launch({ executablePath: process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 600000, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--disable-background-timer-throttling'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
const errs = []
p.on('pageerror', (e) => { if (!/AudioContext/.test(e.message)) errs.push(e.message) })
// (a NEW GAME pressed on the title — save.ts requestErase — once: the reload in 3 continues it)
await p.evaluateOnNewDocument(() => { if (!sessionStorage.getItem('t.seeded')) { sessionStorage.setItem('t.seeded', '1'); sessionStorage.setItem('overhill.erase', '1') } })
const shot = (n) => p.screenshot({ path: path.join(OUT, `${n}.png`) })
const URL = `http://localhost:${PORT}/?sound=0&solorace=0&tier=${process.env.TIER || 'medium'}`
await p.goto(URL, { waitUntil: 'load' })

// ---- 1 THE FILM
await p.waitForFunction(() => window.__oth?.ready && window.__oth.car?.sim, { timeout: 600000, polling: 300 })
const f0 = await p.evaluate(() => ({ on: window.__oth.intro.on, t: window.__oth.intro.t, hud: !document.body.classList.contains('oth-film') }))
check(f0.on && !f0.hud, `a new game: the film plays, the HUD away (t ${f0.t.toFixed(1)} s)`)
await p.waitForFunction(() => window.__oth.intro.t > 11, { timeout: 60000, polling: 200 })
await shot('1_film')
await p.keyboard.press('ShiftLeft')
await sleep(250)
check(await p.evaluate(() => document.querySelector('.oth-intro-skip.on')?.textContent ?? null) === 'Hold Space to skip', 'a key: "Hold Space to skip"')
await p.keyboard.down('Space'); await sleep(300); await p.keyboard.up('Space')
await sleep(400)
check(await p.evaluate(() => window.__oth.intro.on), 'a TAP of Space does not skip it')
await p.keyboard.down('Space'); await sleep(900); await p.keyboard.up('Space')
await p.waitForFunction(() => !window.__oth.intro.on, { timeout: 5000, polling: 100 }).catch(() => {})
await sleep(900)
const f1 = await p.evaluate(() => ({ on: window.__oth.intro.on, hud: !document.body.classList.contains('oth-film') && !document.body.classList.contains('oth-cine-on'), veil: !!document.querySelector('.oth-intro-veil'), cam: window.__oth.camera.position.toArray(), car: window.__oth.car.pos.toArray(), hour: window.__oth.hour }))
check(!f1.on && f1.hud && !f1.veil, 'HELD Space: skipped — the HUD back, the black gone')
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
