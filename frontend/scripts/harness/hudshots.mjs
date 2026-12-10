// hudshots.mjs [outDir] — WHAT THE PLAYER SEES (2026-12-03, the user: "the screen is filled with a lot of things that
// prevent our view … make sure all compact"): stills of the screens that matter, on a DESKTOP (1280×720) and a PHONE
// (Pixel 5 held landscape, touch), and how much of the screen the HUD covers in each (the boxes of what's shown):
//   1 the first game — the title's PLAY, the opening film skipped, then the helper (Hank and his checklists) done
//   2 driving, the tutorial done
//   3 co-op: an event called (its rules), the count, GO
// It runs the server itself (a scratch database) on :5280.   env: PORT (5200), SERVER (the release binary), ONLY=desk|phone,
// SOLO=1 (the first game only — no server)
import puppeteer, { KnownDevices } from 'puppeteer-core'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'

const out = process.argv[2] ?? 'hudshots'
fs.mkdirSync(out, { recursive: true })
const PORT = process.env.PORT || 5200, BASE = `http://localhost:${PORT}`
const SERVER = process.env.SERVER || '../backend/target/release/overhill-server'
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const EV = JSON.parse(fs.readFileSync(new URL('../../../proto/events.json', import.meta.url), 'utf8'))
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'oth-hud-'))
const SOLO = !!process.env.SOLO // (SOLO=1: the first game only — no server, no co-op)
const server = SOLO ? null : spawn(SERVER, [], { env: { ...process.env, OVERHILL_ADDR: '127.0.0.1:5280', OVERHILL_DB: path.join(tmp, 'game.db'), OVERHILL_MAPS: path.resolve('public/oth'), OVERHILL_DRAIN_SECS: '0', OVERHILL_ADMIN: 'hud-admin-token', RUST_LOG: 'warn' }, stdio: ['ignore', 'inherit', 'inherit'] })
process.on('exit', () => { try { server?.kill('SIGKILL') } catch { /* gone */ } })
for (let i = 0; i < (SOLO ? 0 : 100); i++) { try { if ((await fetch('http://127.0.0.1:5280/health')).ok) break } catch { /* not yet */ } await sleep(100) }
const api = async (method, p, body, token) => {
  const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined })
  const j = await r.json().catch(() => null)
  if (!r.ok) throw new Error(`${method} ${p}: ${r.status} ${JSON.stringify(j)}`)
  return j
}
const errs = []
const launch = (w, h) => puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 240000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--mute-audio', `--window-size=${w},${h}`, '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--autoplay-policy=no-user-gesture-required'] })
const page = async (b, device, acct) => {
  const p = await b.newPage()
  if (device) await p.emulate(device); else await p.setViewport({ width: 1280, height: 720 })
  p.on('pageerror', (e) => { if (!/AudioContext/.test(e.message)) errs.push(e.message) })
  await p.evaluateOnNewDocument((a) => { if (a) localStorage.setItem('overhill.player.v1', JSON.stringify(a)) }, acct ?? null)
  return p
}
/** The HUD's cover: the share of the screen under what's shown (fixed, visible, not the canvas / the touch pads). */
const cover = (p) => p.evaluate(() => {
  const W = innerWidth, H = innerHeight, cell = 8, grid = new Uint8Array(Math.ceil(W / cell) * Math.ceil(H / cell))
  const parts = []
  for (const e of document.body.querySelectorAll('body > *, body > * > *')) {
    if (e.tagName === 'CANVAS' || e.closest('.oth-touch') || e.closest('.oh-front')) continue
    const s = getComputedStyle(e)
    if (s.position !== 'fixed' && s.position !== 'absolute') continue
    if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity < 0.1) continue
    const r = e.getBoundingClientRect()
    if (r.width < 4 || r.height < 4 || r.width * r.height > W * H * 0.9) continue
    const bg = s.backgroundColor, solid = bg && !/rgba\(0, 0, 0, 0\)|transparent/.test(bg)
    if (!solid && !e.textContent.trim() && e.tagName !== 'IMG' && e.tagName !== 'svg') continue
    parts.push(`${(e.className && typeof e.className === 'string' ? e.className.split(' ')[0] : e.tagName)} ${Math.round(r.width)}×${Math.round(r.height)}`)
    for (let y = Math.max(0, r.top); y < Math.min(H, r.bottom); y += cell) for (let x = Math.max(0, r.left); x < Math.min(W, r.right); x += cell) grid[Math.floor(y / cell) * Math.ceil(W / cell) + Math.floor(x / cell)] = 1
  }
  let n = 0
  for (const v of grid) n += v
  return { pct: +(100 * n / grid.length).toFixed(1), parts: [...new Set(parts)] }
})
const shot = async (p, name) => {
  const c = await cover(p)
  await p.screenshot({ path: `${out}/${name}.jpg`, quality: 72 })
  console.log(`${name.padEnd(28)} HUD covers ${String(c.pct).padStart(5)} %  — ${c.parts.join(' · ')}`)
  return c
}

const kinds = process.env.ONLY ? [process.env.ONLY] : ['desk', 'phone']
for (const kind of kinds) {
  const device = kind === 'phone' ? KnownDevices['Pixel 5 landscape'] : null
  console.log(`\n==== ${kind} ====`)
  // ---- 1 the first game: the title's PLAY, the tutorial
  {
    const b = await launch(1280, 720)
    const p = await page(b, device)
    await p.goto(`${BASE}/?tier=high&hour=12&time=0&weather=clear&companion=off`, { waitUntil: 'load' })
    // (the title, where there is one — a production build's; the dev / preview page starts straight in)
    await p.waitForFunction(() => window.__oth?.ready || [...document.querySelectorAll('.oh-item')].some((e) => /^(play|continue)/i.test(e.textContent)), { timeout: 240000, polling: 300 })
    if (!(await p.evaluate(() => window.__oth?.ready))) {
      await sleep(2500)
      await shot(p, `${kind}_1_title`)
      await p.evaluate(() => [...document.querySelectorAll('.oh-item')].find((e) => /^play/i.test(e.textContent))?.click())
      await p.waitForFunction(() => window.__oth?.ready, { timeout: 240000, polling: 300 })
    }
    await sleep(4000)
    await shot(p, `${kind}_1_start`)
    // THE FILM (Intro.ts): a new game opens with it — a held finger or Space skips it
    if (await p.evaluate(() => window.__oth.intro?.on)) {
      await sleep(2500)
      await shot(p, `${kind}_1_film`)
      if (device) {
        await p.evaluate(() => document.querySelector('canvas')?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 9, pointerType: 'touch', clientX: 300, clientY: 200 })))
        await sleep(900)
        await p.evaluate(() => window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 9, pointerType: 'touch' })))
      } else { await p.keyboard.down('Space'); await sleep(900); await p.keyboard.up('Space') }
      await p.waitForFunction(() => !window.__oth.intro.on, { timeout: 8000, polling: 100 }).catch(() => errs.push('the film not skipped'))
      await sleep(1500)
    }
    // THE HELPER (Tour.ts): Hank's lines; each checklist done the way a player would — a shot as each list comes up
    const press = async (code, ms = 120) => { await p.keyboard.down(code); await sleep(ms); await p.keyboard.up(code) }
    const pad = (k, ms = 150) => p.evaluate(async (k, ms) => { const e = document.querySelector(`.oth-touch [data-k="${k}"]`); if (!e) return; e.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); await new Promise((r) => setTimeout(r, ms)); e.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })) }, k, ms)
    // (a finger dragged over the game — ChaseCam's touch look; two for a pinch)
    const drag = (dx, dy) => p.evaluate(async (dx, dy) => {
      const c = document.querySelector('canvas'), x = innerWidth / 2, y = innerHeight / 2, ev = (t, o) => new PointerEvent(t, { bubbles: true, pointerType: 'touch', ...o })
      c.dispatchEvent(ev('pointerdown', { pointerId: 11, clientX: x, clientY: y }))
      for (let k = 1; k <= 10; k++) { window.dispatchEvent(ev('pointermove', { pointerId: 11, clientX: x + (dx * k) / 10, clientY: y + (dy * k) / 10 })); await new Promise((r) => setTimeout(r, 16)) }
      window.dispatchEvent(ev('pointerup', { pointerId: 11 }))
    }, dx, dy)
    const pinch = (out) => p.evaluate(async (out) => {
      const c = document.querySelector('canvas'), x = innerWidth / 2, y = innerHeight / 2, ev = (t, o) => new PointerEvent(t, { bubbles: true, pointerType: 'touch', ...o })
      c.dispatchEvent(ev('pointerdown', { pointerId: 21, clientX: x - 60, clientY: y })); c.dispatchEvent(ev('pointerdown', { pointerId: 22, clientX: x + 60, clientY: y }))
      for (let k = 1; k <= 10; k++) { window.dispatchEvent(ev('pointermove', { pointerId: 22, clientX: x + 60 + (out ? -5 : 8) * k, clientY: y })); await new Promise((r) => setTimeout(r, 16)) }
      window.dispatchEvent(ev('pointerup', { pointerId: 21 })); window.dispatchEvent(ev('pointerup', { pointerId: 22 }))
    }, out)
    const mouse = async (dx, dy) => { await p.mouse.move(640, 360); for (let k = 1; k <= 12; k++) { await p.mouse.move(640 + (dx * k) / 12, 360 + (dy * k) / 12); await sleep(16) } }
    const seen = []
    let saidShot = false
    for (let k = 0; k < 240; k++) {
      const st = await p.evaluate(() => window.__oth.tour.step)
      if (!st) break
      if (!saidShot) { saidShot = true; await sleep(1500); await shot(p, `${kind}_1_hank`) }
      const todo = st.list.find((i) => !i.done)
      if (!todo) { await sleep(300); continue }
      if (!seen.includes(st.list[0].label)) { seen.push(st.list[0].label); await sleep(700); await shot(p, `${kind}_1_list${seen.length}_${st.list[0].label.replace(/[^a-z]+/gi, '').toLowerCase()}`) }
      const w = todo.label.toLowerCase()
      if (device) {
        if (w === 'look left') await drag(-200, 0)
        else if (w === 'look right') await drag(200, 0)
        else if (w === 'look up') await drag(0, -120)
        else if (w === 'look down') await drag(0, 120)
        else if (w === 'zoom in') await pinch(false)
        else if (w === 'zoom out') await pinch(true)
        else if (/drive/.test(w)) await pad('gas', 1400)
        else if (/steer/.test(w)) { await pad('left'); await pad('right') }
        else if (/brake/.test(w)) await pad('brake', 900)
        else if (/open the map/.test(w)) { await p.evaluate(() => document.querySelector('.oth-radar-box')?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))); await sleep(900); await shot(p, `${kind}_1_map`) }
        else if (/close/.test(w)) await p.evaluate(() => document.querySelector('.oth-map-close')?.click())
      } else {
        if (w === 'look left') await mouse(-220, 0)
        else if (w === 'look right') await mouse(220, 0)
        else if (w === 'look up') await mouse(0, -130)
        else if (w === 'look down') await mouse(0, 130)
        else if (w === 'zoom in') await p.mouse.wheel({ deltaY: -120 })
        else if (w === 'zoom out') await p.mouse.wheel({ deltaY: 120 })
        else if (/^drive/.test(w)) await press('KeyW', 1300)
        else if (/steer/.test(w)) { await press('KeyA'); await press('KeyD') }
        else if (/brake/.test(w)) await press('KeyS', 900)
        else if (/open the map/.test(w)) { await press('Tab'); await sleep(900); await shot(p, `${kind}_1_map`) }
        else if (/close/.test(w)) await press('Tab')
      }
      await sleep(500)
    }
    const left = await p.evaluate(() => window.__oth.tour.step)
    console.log(`   the helper's lists: ${seen.join(' → ')} — ${left ? `STUCK at "${left.say}" (${left.list.filter((i) => !i.done).map((i) => i.label).join(', ')})` : 'done'}`)
    if (left) errs.push(`the helper stuck at ${left.say}`)
    await sleep(1500)
    await shot(p, `${kind}_1_after`)
    await b.close()
  }
  // ---- 2 + 3 co-op: two players; driving; an event called, the count, GO
  if (!SOLO) {
    const [a1, a2] = [await api('POST', '/v1/players', { name: 'Asha' }), await api('POST', '/v1/players', { name: 'Ravi' })]
    const W = await api('POST', '/v1/worlds', { name: 'Look', visibility: 'invite' }, a1.token)
    await api('POST', '/v1/worlds/join', { code: W.code }, a2.token)
    const bA = await launch(1280, 720), bB = await launch(1280, 720)
    const A = await page(bA, device, a1), B = await page(bB, null, a2)
    for (const p of [A, B]) await p.goto(`${BASE}/?coop=${W.id}&tier=high&tour=0&tips=0&save=0&hour=12&time=0&weather=clear&companion=off`, { waitUntil: 'load' })
    for (const p of [A, B]) await p.waitForFunction(() => window.__oth?.ready && window.__oth.coop && !window.__oth.coop.session.closed, { timeout: 240000, polling: 500 })
    await sleep(3000)
    await A.bringToFront()
    if (device) await A.evaluate(() => document.querySelector('.oth-touch [data-k="gas"]')?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })))
    else await A.keyboard.down('KeyW')
    await sleep(2500)
    await shot(A, `${kind}_2_driving`)
    if (!device) await A.keyboard.up('KeyW')
    else await A.evaluate(() => document.querySelector('.oth-touch [data-k="gas"]')?.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })))
    const r = await A.evaluate(() => window.__oth.coop.session.callEvent('race').then(() => 'called', (e) => e.message))
    console.log(`   (a race called: ${r})`)
    await sleep(1500)
    await shot(A, `${kind}_3_called`)
    await sleep(4000)
    await shot(A, `${kind}_3_called_later`)
    // (both into its ring: the count, GO)
    const ev = await A.evaluate(() => { const s = window.__oth.events.state; return s ? { kind: s.kind, course: s.course } : null })
    const st = ev ? EV.courses[ev.kind][ev.course].start : null
    if (st) {
      for (const [i, p] of [A, B].entries()) await p.evaluate((x, z) => window.__oth.car.placeAt(x, z, 0), st[0] + i * 5, st[1])
      await A.waitForFunction(() => window.__oth.events.state?.phase === 'count', { timeout: 40000, polling: 100 }).catch(() => {})
      await sleep(1200)
      await shot(A, `${kind}_3_count`)
      await A.waitForFunction(() => window.__oth.events.state?.phase === 'run', { timeout: 20000, polling: 50 }).catch(() => {})
      await sleep(250)
      await shot(A, `${kind}_3_go`)
      await sleep(3000)
      await shot(A, `${kind}_3_running`)
    } else console.log('   (no start to drive to)')
    await bA.close(); await bB.close()
  }
}
console.log(`\npage errors: ${errs.length} ${[...new Set(errs)].join(' | ').slice(0, 300)}`)
server?.kill()
process.exit(0)
