// coopfollow.mjs — A FOLLOWER IN CO-OP (2026-12-09 — the user: "join the public and I will join too … just follow me
// and do what I do; you do all in headless, I will check on the phone"). One headless player joins the public session
// through the CO-OP screen as a person does, then keeps to the first other player in the room:
//   - they drive: the GPS set to them and the AUTOPILOT drives there (the game's own — Autopilot.ts), the waypoint moved
//     as they move; within ~25 m it lets go and brakes
//   - they get out (on foot, climbing): it stops, gets out (F) and walks to them (Character.steer), stands off ~4 m
//   - they get back in: it walks back to its car and gets in (F)
//   - too far behind (> 700 m — they flew, or the bot's stuck): its car set down near them (the RESET's own placeAt)
// (no ?tier= — it skips the title menu: main.ts `direct`.) Needs the server (cd backend && cargo run) and the game (npm run preview:lan — https on :5300, or dev :5200 — PORT, HTTPS=1).
//   node scripts/harness/coopfollow.mjs     env: NAME (Claude) PORT (5300) HTTPS (1) LEAD (a player's name to follow)
import puppeteer from 'puppeteer-core'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const PORT = process.env.PORT || 5300, BASE = `${process.env.HTTPS === '0' ? 'http' : 'https'}://localhost:${PORT}`
const NAME = process.env.NAME || 'Claude', LEAD = process.env.LEAD || ''
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', acceptInsecureCerts: true, protocolTimeout: 600000,
  args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--ignore-certificate-errors', '--window-size=960,540', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'],
  defaultViewport: { width: 960, height: 540 } })
const p = await b.newPage()
p.on('pageerror', (e) => { if (!/AudioContext/.test(e.message)) console.log('[page error]', e.message.slice(0, 200)) })
const clickText = (sel, text) => p.evaluate((sel, text) => { const e = [...document.querySelectorAll(sel)].find((e) => e.textContent.toLowerCase().includes(text)); e?.click(); return !!e }, sel, text)
await p.goto(`${BASE}/?sound=0&tour=0&tips=0&solorace=0`, { waitUntil: 'load' })
await p.waitForSelector('.oh-item', { timeout: 120000 })
await clickText('.oh-item', 'co-op'); await p.waitForSelector('.oh-in-name'); await sleep(800)
await p.click('.oh-in-name', { clickCount: 3 }); await p.keyboard.press('Backspace'); await p.type('.oh-in-name', NAME)
if (!(await clickText('.oh-row', 'find a public session'))) throw new Error('no "Find a public session" on the CO-OP screen')
await p.waitForFunction(() => window.__oth?.ready && window.__oth.car?.sim && window.__oth.coop && !window.__oth.coop.session.closed, { timeout: 600000, polling: 500 })
const code = await p.evaluate(() => window.__oth.coop.session.world.code)
console.log(`${NAME} is in the public session ${code} — waiting for someone to follow`)

const say = (m) => console.log(`${new Date().toLocaleTimeString()}  ${m}`)
let mode = '', lastWho = ''
for (;;) {
  await sleep(700)
  let r
  try {
    r = await p.evaluate((LEAD) => {
      const o = window.__oth, S = o.coop?.session
      if (!S || S.closed) return { gone: true }
      const ps = o.coop.remotes.players().filter((q) => !Number.isNaN(q.x) && q.kind >= 0)
      const t = ps.find((q) => LEAD && q.name.toLowerCase() === LEAD.toLowerCase()) ?? ps[0]
      const me = o.youPos(), onFoot = o.onFoot
      if (!t) { if (o.autopilot.on) o.autopilot.stop(); if (o.hero) o.hero.steer = null; return { none: true, n: S.remotes.size } }
      const dx = t.x - me.x, dz = t.z - me.z, d = Math.hypot(dx, dz)
      return { who: t.name, sid: t.sid, kind: t.kind, inCar: t.in, d, me: [me.x, me.z], to: [t.x, t.z], onFoot, ap: o.autopilot.on, carD: Math.hypot(o.car.pos.x - me.x, o.car.pos.z - me.z), mySid: S.me.sid }
    }, LEAD)
  } catch (e) { say(`(read failed: ${e.message.slice(0, 80)})`); continue }
  if (r.gone) { say('the session closed'); break }
  if (r.none) { if (mode !== 'wait') say(`waiting — ${r.n} other(s) in the room, none seen yet`); mode = 'wait'; continue }
  if (r.who !== lastWho) { say(`following ${r.who}`); lastWho = r.who }
  // what they're on: 0 foot, 6 a ladder, 5 a seat (a passenger), else a vehicle
  const theyWalk = r.kind === 0 || r.kind === 6
  const set = (m) => { if (m !== mode) { say(`${m}  (${r.d.toFixed(0)} m)`); mode = m } }
  // far behind: catch up — the car set down near them, behind their way from us
  if (r.d > 700 && !r.onFoot) {
    set('catching up')
    await p.evaluate((to, me) => {
      const o = window.__oth, ux = me[0] - to[0], uz = me[1] - to[1], l = Math.hypot(ux, uz) || 1
      const x = to[0] + ux / l * 30, z = to[1] + uz / l * 30
      if (o.autopilot.on) o.autopilot.stop()
      o.car.placeAt(x, z, Math.atan2(-(to[0] - x), -(to[1] - z)))
    }, r.to, r.me)
    await sleep(2500)
    continue
  }
  if (theyWalk && r.d < 150) {
    // they're on foot near us: out and walk to them
    if (!r.onFoot) {
      set('they got out — stopping, getting out')
      await p.evaluate(() => { const o = window.__oth; if (o.autopilot.on) o.autopilot.stop() })
      // (brake to a stop first: F at speed isn't a way out)
      await p.keyboard.down('Space'); await sleep(1500); await p.keyboard.up('Space')
      await p.keyboard.press('KeyF'); await sleep(2500)
      continue
    }
    set('walking with them')
    await p.evaluate((to, me, d) => {
      const h = window.__oth.hero, dx = to[0] - me[0], dz = to[1] - me[1], l = Math.hypot(dx, dz) || 1
      h.steer = d > 4 ? { x: dx / l, z: dz / l, pace: d > 25 ? 7.2 : d > 10 ? 4.6 : 1.7 } : null
    }, r.to, r.me, r.d)
    continue
  }
  if (r.onFoot) {
    // they're driving (or far): back to our car and in
    if (r.carD > 3.5) {
      set('back to my car')
      await p.evaluate(() => { const o = window.__oth, h = o.hero, dx = o.car.pos.x - h.pos.x, dz = o.car.pos.z - h.pos.z, l = Math.hypot(dx, dz) || 1; h.steer = { x: dx / l, z: dz / l, pace: l > 10 ? 7.2 : 1.7 } })
      // (a long way from it: CALL VEHICLE would do — here the car's brought to us)
      if (r.carD > 120) await p.evaluate(() => { const o = window.__oth, h = o.hero; o.car.placeAt(h.pos.x + 4, h.pos.z + 4, h.heading) })
      continue
    }
    set('getting in')
    await p.evaluate(() => { window.__oth.hero.steer = null })
    await p.keyboard.press('KeyF'); await sleep(3000)
    continue
  }
  // both driving: the GPS on them, the autopilot drives; near — let go and brake
  if (r.d < 25) {
    if (r.ap) await p.evaluate(() => window.__oth.autopilot.stop())
    set('alongside')
    continue
  }
  set('driving after them')
  await p.evaluate((to, who, ap) => {
    const o = window.__oth, w = o.guide.waypoint
    if (!w || Math.hypot(w.x - to[0], w.z - to[1]) > 30) o.guide.set({ world: o.world.id, x: to[0], z: to[1], name: who }, o.youPos())
    if (!ap && o.guide.route) o.autopilot.start()
  }, r.to, r.who, r.ap)
}
await b.close()
