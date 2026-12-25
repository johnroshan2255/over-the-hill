// firstten.mjs [outdir] — THE FIRST TEN MINUTES, AT A PLAYER'S PACE (2026-12-25 — CrazyGames' launch day: 71 % reach one
// minute, 7 % ten): a new profile, the title, PLAY, then the game as it comes, in real time — the keys and the mouse,
// nobody set down anywhere, the long drives by the autopilot (O) —, a line for every change of what the player is told,
// earns or is offered, a picture every 20 s.   env: PORT (4177, a build:test one), MINS (10), READ (3.5 s on a card)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const out = process.argv[2] || 'firstten'; fs.mkdirSync(out, { recursive: true })
const PORT = process.env.PORT || 4177, MINS = +(process.env.MINS || 10), READ = +(process.env.READ || 3.5) * 1000
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 300000, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--window-size=1280,720'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage(); p.on('pageerror', (e) => console.log('  PAGE ERROR', e.message))
let T0 = Date.now(); const at = () => { const s = (Date.now() - T0) / 1000; return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` }
const say = (m) => console.log(at().padStart(5), m)
await p.goto(`http://127.0.0.1:${PORT}/index.html`, { waitUntil: 'load' })
const btn = () => p.evaluate(() => { const e = [...document.querySelectorAll('button.oh-item')].find((x) => /^(Play|New start)/i.test(x.textContent.trim())); if (!e) return null; const r = e.getBoundingClientRect(); return r.width ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null })
let q; while (!(q = await btn())) await sleep(200)
say('the title is up'); await sleep(2500); await p.mouse.click(q.x, q.y)
await p.waitForFunction(() => window.__oth?.ready && window.__oth.tutorial, { timeout: 180000, polling: 200 })
T0 = Date.now(); say('PLAYING (clock starts)')
const look = () => p.evaluate(() => { const o = window.__oth, tx = (s) => { const e = document.querySelector(s); return e && (e.offsetParent !== null || getComputedStyle(e).display !== 'none') ? e.innerText.replace(/\s+/g, ' ').trim() : '' }
  return { t: o.tutorial, obj: tx('.oth-obj'), ev: tx('.oth-event.on') || tx('.oth-solo'), prompt: tx('.oth-prompt'), coins: o.journal?.coins, kmh: Math.round(o.car.speedKmh), x: o.car.pos.x, z: o.car.pos.z, foot: o.onFoot, hank: o.hank?.info, ap: o.autopilot?.on, regions: o.regions.unlocked.size, tower: o.tutTower, mark: o.tutMark, winch: o.winch.state, reel: o.winch.reel } })
let done = false
const press = async (c, h = 70) => { await p.keyboard.down(c); await sleep(h); await p.keyboard.up(c) }
// the watcher: what the player sees, whenever it changes
const seen = {}; let dist = 0, lp = null, still = 0
const watch = (async () => { let k = 0
  while (!done) { try { const s = await look(); const show = { TASK: s.t?.task, CARD: s.t?.card, HANK: s.t?.hank, LINE: s.t ? '' : s.obj.replace(/\d[\d.,]* ?k?m\b/g, '#'), EVENT: s.ev.replace(/\d+:\d+|\d[\d.]* ?k?m\b|\d+ s/g, '#'), COINS: s.coins, REGIONS: s.regions }
      for (const [n, v] of Object.entries(show)) if (v !== seen[n]) { if (v || v === 0) say(`${n.padEnd(7)} ${n === 'LINE' ? s.obj : v}`); seen[n] = v }
      if (lp) dist += Math.hypot(s.x - lp.x, s.z - lp.z) < 60 ? Math.hypot(s.x - lp.x, s.z - lp.z) : 0; lp = s; if (s.kmh < 2) still++
      if (k++ % 40 === 0) await p.screenshot({ path: `${out}/${at().replace(':', 'm').padStart(5, '0')}.jpg`, type: 'jpeg', quality: 60 }) } catch (e) { console.log('  watch', e.message.slice(0, 80)) }
    await sleep(500) } })()
const driveKeys = async (tx, tz, near) => { // one short turn of the keys towards (tx, tz)
  const w = await p.evaluate((tx, tz) => { const c = window.__oth.car, d = Math.hypot(tx - c.pos.x, tz - c.pos.z); let e = Math.atan2(-(tx - c.pos.x), -(tz - c.pos.z)) - c.sim.heading; e = Math.atan2(Math.sin(e), Math.cos(e)); return { d, e, v: c.speedKmh } }, tx, tz)
  if (w.d < near) { await press('Space', 500); return true }
  // (near it and pointed away: back up, turning the nose to it — forward it only goes round it)
  const rev = w.d < 30 && Math.abs(w.e) > 0.7, ks = []; if (rev) ks.push('KeyS', w.e > 0 ? 'KeyD' : 'KeyA'); else { if (w.v < Math.min(35, 8 + w.d)) ks.push('KeyW'); if (w.e > 0.12) ks.push('KeyA'); if (w.e < -0.12) ks.push('KeyD') }
  for (const k of ks) await p.keyboard.down(k); await sleep(rev ? 700 : 180); for (const k of ks) await p.keyboard.up(k); return false }
const scr = (x, y, z) => p.evaluate((x, y, z) => { const o = window.__oth, c = o.camera, M = c.matrixWorldInverse.elements, P = c.projectionMatrix.elements; const vx = M[0] * x + M[4] * y + M[8] * z + M[12], vy = M[1] * x + M[5] * y + M[9] * z + M[13], vz = M[2] * x + M[6] * y + M[10] * z + M[14], w = -vz; return { x: (P[0] * vx + P[8] * vz) / w * 640 + 640, y: -(P[5] * vy + P[9] * vz) / w * 360 + 360, front: vz < 0 } }, x, y, z)
const autopilot = async (s) => { if (!s.ap && s.kmh < 3) { await press('KeyO'); await sleep(1500) } }
let turn = 0, last = '', since = Date.now(), warned = false
while (Date.now() - T0 < MINS * 60000) {
  let s; try { s = await look() } catch { await sleep(500); continue }
  const key = s.t?.card || s.t?.task || 'free'
  if (key !== last) { last = key; since = Date.now(); warned = false; if (!s.t?.card) await sleep(1300) }
  if (Date.now() - since > 120000 && s.t && !warned) { warned = true; say(`(two minutes on "${key}" — ${JSON.stringify({ foot: s.foot, kmh: s.kmh, prompt: s.prompt, winch: s.winch })})`) }
  if (s.t?.card) { await sleep(READ); await press('Enter'); await sleep(500); continue }
  const t = s.t?.task ?? ''
  if (/yellow circle/.test(t)) { const c = await p.evaluate(() => { const c = window.__oth.crates.spots.find((q) => q.id >= 900000); return c && { x: c.x || c.tx, z: c.z || c.tz } }); if (c) await driveKeys(c.x, c.z, 3); continue }
  if (/open the crate/i.test(t)) { if (s.kmh > 2) await press('KeyS', 250); else await press('KeyE'); await sleep(500); continue }
  if (/Call Hank/.test(t)) { await press('KeyQ'); await sleep(900); const g = await p.evaluate(() => { const g = document.querySelector('.oth-wheel [data-id="hank"] path.bg') ?? document.querySelector('.oth-wheel [data-id="hank"]'); if (!g) return null; const r = g.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } }); if (g) { await p.mouse.move(g.x, g.y, { steps: 5 }); await sleep(200); await p.mouse.down(); await sleep(50); await p.mouse.up() } await sleep(1200); continue }
  if (/Look around/.test(t)) { for (const dx of [260, -520, 260]) { await p.mouse.move(640, 360); await p.mouse.down({ button: 'right' }); await p.mouse.move(640 + dx, 320, { steps: 8 }); await p.mouse.up({ button: 'right' }); await sleep(200) } await p.mouse.wheel({ deltaY: -300 }); await sleep(300); await p.mouse.wheel({ deltaY: 300 }); await sleep(600); continue }
  if (/Send Hank/.test(t)) { await sleep(2500); await press('KeyN'); await sleep(800); continue }
  if (/Aim the winch/.test(t)) { await press('KeyE'); await sleep(900); continue }
  if (/Hook the marked/.test(t)) { if (s.winch === 'stowed') { say('(the aim is off, the task does not say so — E again)'); await press('KeyE'); await sleep(900) }
    const cs = await p.evaluate(() => { const o = window.__oth, m = o.tutMark; return o.winch.cands.filter((c) => c.what === 'Tree' && c.run < 24).sort((a, b) => m ? Math.hypot(a.x - m.x, a.z - m.z) - Math.hypot(b.x - m.x, b.z - m.z) : 0).slice(0, 4).map((c) => ({ x: c.x, y: c.y + 1, z: c.z })) })
    let hit = false; for (const c of cs) { const g = await scr(c.x, c.y, c.z); if (!g.front || g.x < 10 || g.x > 1270 || g.y < 10 || g.y > 710) continue; await p.mouse.move(g.x, g.y, { steps: 4 }); await sleep(300); await p.mouse.down(); await sleep(40); await p.mouse.up(); await sleep(900); if ((await look()).winch === 'hooked') { hit = true; break } }
    if (!hit) { await p.evaluate((k) => window.__oth.chase.hold?.(k * 1.2, 0.2), turn++); await sleep(700) } continue }
  if (/^Pull/.test(t)) { if (!s.reel) await press('KeyE'); await sleep(1500); continue }
  if (/Unhook/.test(t)) { await press('KeyE', 800); await sleep(500); continue }
  if (/Drive to/.test(t)) { const d = Math.hypot(s.x - s.tower.x, s.z - s.tower.z); if (d < 35) { if (s.ap) await press('KeyO'); await driveKeys(s.tower.x, s.tower.z, 9) } else { await autopilot(s); await sleep(500) } continue }
  if (/Get out/.test(t)) { if (s.kmh > 2) await press('Space', 500); else await press('KeyF'); await sleep(1500); continue }
  if (/^Climb (?!down)/.test(t)) { if (/Climb/i.test(s.prompt)) { await press('KeyF'); await sleep(2500) } else if (s.foot) { const w = await p.evaluate((x, z) => { const o = window.__oth, e = o.camera.matrixWorld.elements, fx = -e[8], fz = -e[10], n = Math.hypot(fx, fz) || 1, dx = x - o.hero.pos.x, dz = z - o.hero.pos.z; return Math.atan2((dx * -fz + dz * fx) / n, (dx * fx + dz * fz) / n) }, s.tower.x, s.tower.z)
      const ks = []; if (Math.abs(w) < 1.18) ks.push('KeyW'); if (Math.abs(w) > 1.96) ks.push('KeyS'); if (w > 0.39 && w < 2.75) ks.push('KeyD'); if (w < -0.39 && w > -2.75) ks.push('KeyA'); for (const k of ks) await p.keyboard.down(k); await sleep(200); for (const k of ks) await p.keyboard.up(k) } await sleep(100); continue }
  if (/Climb down/.test(t)) { if (/Climb down/i.test(s.prompt)) await press('KeyF'); await sleep(1200); continue }
  if (/Open the map/.test(t)) { await press('KeyM'); await sleep(1500); continue }
  if (/Teleport/.test(t)) { const g = await p.evaluate(() => { const o = window.__oth, R = o.regions, r = R.list.find((q) => R.unlocked.has(q.id)), t = R.towerAt(r); return o.mapAt(t.x, t.z) }); await p.mouse.click(g.x, g.y); await sleep(1500); await p.evaluate(() => [...document.querySelectorAll('.oth-map-pick button')].find((b) => /Teleport/i.test(b.textContent))?.click()); await sleep(2500); continue }
  if (!s.t) { if (s.foot) { await press('KeyF'); await sleep(2000) } else await autopilot(s) } // after it: where the line says, by the GPS
  await sleep(500)
}
done = true; await watch
console.log(`\ndriven ${(dist / 1000).toFixed(2)} km; the car stood still ${Math.round(still / 2)} s of ${MINS * 60}`)
await b.close(); process.exit(0)
