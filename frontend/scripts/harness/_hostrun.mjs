// _hostrun.mjs [ONLY=id,id] — the host's game (Chrome on :9333) completes every locked region as its objective asks:
// its places visited (the car driven into each one's circle), its land covered (the car moved across it), then on foot
// to its tower's ladder, F, up, the survey, F down, back in the car. What can't be done is said (STUCK …).
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const OUT = 'C:/Users/johnr/.claude/jobs/282f2242/tmp/host'
fs.mkdirSync(OUT, { recursive: true })
const b = await puppeteer.connect({ browserURL: 'http://127.0.0.1:9333', defaultViewport: null, protocolTimeout: 900000 })
const p = (await b.pages()).find((q) => /localhost:5200/.test(q.url()))
console.log('connected'); await p.bringToFront(); console.log('front')
const errs = []
p.on('pageerror', (e) => { errs.push(e.message); console.log('PAGE ERR', e.message.slice(0, 200)) })
const ev = (f, ...a) => p.evaluate(f, ...a)
const issues = []
const stuck = (what) => { issues.push(what); console.log('STUCK', what) }
const press = async (code, hold = 80) => { await p.keyboard.down(code); await sleep(hold); await p.keyboard.up(code) }
const shot = (n) => p.screenshot({ path: `${OUT}/${n}.png` }).catch(() => {})
// (keys a killed run left down: up)
{ const cdp = await p.createCDPSession(); for (const [key, code, kc] of [['w', 'KeyW', 87], ['a', 'KeyA', 65], ['s', 'KeyS', 83], ['d', 'KeyD', 68], ['Shift', 'ShiftLeft', 16], ['Control', 'ControlLeft', 17]]) await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: kc }); await cdp.detach() }
console.log('keys up'); const VW = await ev(() => innerWidth), VH = await ev(() => innerHeight)
const st = () => ev(() => { const o = window.__oth; return { onFoot: o.onFoot, climb: o.climb?.phase ?? null, unlocked: [...o.regions.unlocked], coins: o.journal?.coins, car: [Math.round(o.car.pos.x), Math.round(o.car.pos.z)], prompt: document.querySelector('.oth-prompt')?.textContent ?? '', obj: document.querySelector('.oth-obj')?.textContent ?? '' } })
const resume = async () => { const r = await ev(() => { const b = [...document.querySelectorAll('button')].find((b) => b.offsetParent && /^Resume/.test(b.textContent.trim())); if (b) { b.click(); return true } return false }); if (r) await sleep(500); return r }
// close whatever card / note / offer is up
const clear = async () => {
  await resume()
  const s = await ev(() => ({ note: !!window.__oth.survey.noteOpen, map: !!window.__oth.mapOpen, offer: !!document.querySelector('.oth-event-acts button, .oth-offer button') }))
  if (s.map) { await press('KeyM'); await sleep(400) }
  else if (s.note) { await press('Escape'); await sleep(300) }
  if (await ev(() => !!window.__oth.mapOpen)) { await press('Escape'); await sleep(300) }
  if (s.offer) { await press('KeyN'); await sleep(300) }
  await resume()
}
const inCar = async () => {
  if (!(await ev(() => window.__oth.onFoot))) return true
  await ev(() => { const o = window.__oth, c = o.car.pos, h = o.hero.pos; if (Math.hypot(c.x - h.x, c.z - h.z) > 12) o.hero.appear(c.x + 3, c.z + 3, 0) })
  await sleep(600)
  // to the driver's door (either side: local x ∓1.9 m), till "Get in" shows, then F
  for (let k = 0; k < 3; k++) for (const side of [-1.9, 1.9, -1.9 * 1.4]) {
    const c = await ev(() => { const o = window.__oth; return { x: o.car.pos.x, z: o.car.pos.z, h: o.car.sim.heading } })
    const tx = c.x + side * Math.cos(c.h) - 0.2 * Math.sin(c.h), tz = c.z - side * Math.sin(c.h) - 0.2 * Math.cos(c.h)
    const w = await walkTo(tx, tz, 0.5, /Get in/, 40)
    if (/Get in/.test((w?.prompt ?? '') + (await ev(() => document.querySelector('.oth-prompt')?.textContent ?? '')))) { await press('KeyF'); await sleep(3500); if (!(await ev(() => window.__oth.onFoot))) return true }
  }
  await sleep(2000)
  return !(await ev(() => window.__oth.onFoot))
}
// on foot: the keys nearest the way to (tx, tz), by the camera's heading (tutorial.mjs's walk)
const walkTo = async (tx, tz, near = 0.9, until = null, steps = 160) => {
  for (let k = 0; k < steps; k++) {
    if (k % 10 === 0) await resume()
    const w = await ev((tx, tz) => { const o = window.__oth, e = o.camera.matrixWorld.elements; const fx = -e[8], fz = -e[10], n = Math.hypot(fx, fz) || 1; const dx = tx - o.hero.pos.x, dz = tz - o.hero.pos.z; return { d: Math.hypot(dx, dz), fw: (dx * fx + dz * fz) / n, rt: (dx * -fz + dz * fx) / n, prompt: document.querySelector('.oth-prompt')?.textContent ?? '' } }, tx, tz)
    if (w.d < near || (until && until.test(w.prompt))) return w
    const a = Math.atan2(w.rt, w.fw), keys = []
    if (Math.abs(a) < 1.18) keys.push('KeyW'); if (Math.abs(a) > 1.96) keys.push('KeyS')
    if (a > 0.39 && a < 2.75) keys.push('KeyD'); if (a < -0.39 && a > -2.75) keys.push('KeyA')
    keys.push('ControlLeft')
    for (const k2 of keys) await p.keyboard.down(k2)
    await sleep(Math.min(400, 60 + w.d * 60))
    for (const k2 of keys) await p.keyboard.up(k2)
    await sleep(80)
  }
  return null
}
// the car set down at (x, z) facing (tx, tz)
const putCar = async (x, z, tx, tz, exact = false) => {
  const q = exact ? { x, z } : await ev((x, z) => { const m = window.__oth.world.map
    const ok = (x, z) => { if (m.waterAt(x, z) !== null || Math.abs(x) > m.play - 60 || Math.abs(z) > m.play - 60) return false; const h = [m.height(x + 3, z), m.height(x - 3, z), m.height(x, z + 3), m.height(x, z - 3)]; return Math.max(...h) - Math.min(...h) < 1.4 }
    if (ok(x, z)) return { x, z }
    for (const r of [4, 8, 12, 18, 26, 36]) for (let a = 0; a < 12; a++) { const px = x + r * Math.cos(a * 0.5236), pz = z + r * Math.sin(a * 0.5236); if (ok(px, pz)) return { x: px, z: pz } }
    return { x, z } }, x, z)
  await ev((x, z, tx, tz) => { const o = window.__oth; o.physics.follow(x, z); o.car.placeAt(x, z, Math.atan2(tx - x, tz - z)) }, q.x, q.z, tx, tz)
  await sleep(1000)
  const up = await ev(() => { const r = window.__oth.car.sim.body.rotation(); return 1 - 2 * (r.x * r.x + r.z * r.z) })
  if (up < 0.75) { await ev(() => window.__oth.car.reset()); await sleep(1200) }
  return q
}
const fixCar = async () => {
  const d = await ev(() => ({ dmg: window.__oth.car.damage?.percent ?? 0, coins: window.__oth.journal?.coins ?? 0 }))
  if (d.dmg < 0.4) return
  await press('Digit5'); await sleep(700)
  await press(d.coins >= 400 ? 'Digit7' : 'Digit8'); await sleep(2000)
  console.log('  car repaired:', JSON.stringify(await ev(() => ({ dmg: window.__oth.car.damage?.percent, coins: window.__oth.journal?.coins }))))
}
const drive = async (ms) => { await p.keyboard.down('KeyW'); await sleep(ms); await p.keyboard.up('KeyW'); await p.keyboard.down('KeyS'); await sleep(500); await p.keyboard.up('KeyS') }

// ---- a place: the car near it, its circle settled, driven into
const visit = async (l) => {
  await clear()
  const dry = (x, z) => ev((x, z) => { const m = window.__oth.world.map; return m.waterAt(x, z) === null && Math.abs(x) < m.play - 80 && Math.abs(z) < m.play - 80 }, x, z)
  // a spot ~60 m off on the tower's side, dry
  let sx = l.x, sz = l.z
  for (const r of [60, 40, 90, 25]) { let ok = false; for (let a = 0; a < 8; a++) { const x = l.x + r * Math.cos(a * 0.785 + l.id), z = l.z + r * Math.sin(a * 0.785 + l.id); if (await dry(x, z)) { sx = x; sz = z; ok = true; break } } if (ok) break }
  await putCar(sx, sz, l.x, l.z); await sleep(1200)
  // nudged: PlaceMarks settles only while you play (not idle) and within 320 m
  await drive(300); await sleep(1300)
  let m = await ev((id) => { const pm = window.__oth.placeMarks, v = pm?.marks?.get(id); return v === undefined ? 'unsettled' : v ? { x: v.x, y: v.y, z: v.z } : null }, l.id)
  for (let k = 0; k < 6 && m === 'unsettled'; k++) { await drive(250); await sleep(900); m = await ev((id) => { const v = window.__oth.placeMarks?.marks?.get(id); return v === undefined ? 'unsettled' : v ? { x: v.x, y: v.y, z: v.z } : null }, l.id) }
  const found = () => ev((id) => window.__oth.world.landmarks.found.has(id), l.id)
  if (await found()) return 'found-near'
  if (m === 'unsettled') return 'no circle settled'
  const tgt = m ?? { x: l.x, z: l.z }
  const tries = []
  for (const back of [7, 12, 0]) {
    const a = Math.atan2(sx - tgt.x, sz - tgt.z) + (back === 12 ? 1.2 : 0)
    if (back) {
      const at = await putCar(tgt.x + back * Math.sin(a), tgt.z + back * Math.cos(a), tgt.x, tgt.z)
      await ev((t) => { const o = window.__oth; o.car.placeAt(o.car.pos.x, o.car.pos.z, Math.atan2(t.x - o.car.pos.x, t.z - o.car.pos.z)) }, tgt); await sleep(700)
      let minD = 1e9; await p.keyboard.down('KeyW')
      for (let t = 0; t < 50; t++) { await sleep(100); const d = await ev((t) => Math.hypot(window.__oth.car.pos.x - t.x, window.__oth.car.pos.z - t.z), tgt); minD = Math.min(minD, d); if (d < 1.0 || (await found())) break; if (t > 10 && d > minD + 3) break }
      await p.keyboard.up('KeyW'); await press('KeyS', 400)
      tries.push(`${back}m→${minD.toFixed(1)}`)
    } else { await putCar(tgt.x, tgt.z, tgt.x + 5, tgt.z, true); await drive(150) }
    await sleep(800)
    if (await found()) return (back === 0 ? 'found only when set in its circle' : `found (driven in from ${back} m)`) + (tries.length > 1 || back === 0 ? ` [${tries.join(' ')}]` : '')
  }
  const why = await ev((id, t) => { const o = window.__oth, c = o.car.pos; return { car: [c.x, c.y, c.z].map(Math.round), mark: t && [t.x, t.y, t.z].map(Math.round), d: t ? +Math.hypot(c.x - t.x, c.z - t.z).toFixed(1) : null, dy: t?.y != null ? +(c.y - t.y).toFixed(1) : null } }, l.id, m)
  return `NOT FOUND ${JSON.stringify(why)}`
}

// ---- the land: the car moved across it (twice a second the survey marks cells within 120 m)
const explore = async (id) => {
  const pts = await ev((id) => {
    const o = window.__oth, R = o.regions, m = o.world.map, t = R.towerAt(R.list[id]), out = []
    for (let x = -m.play + 100; x < m.play - 100; x += 160) for (let z = -m.play + 100; z < m.play - 100; z += 160) {
      if (R.of(x, z).id !== id || m.waterAt(x, z) !== null) continue
      out.push({ x, z, d: Math.hypot(x - t.x, z - t.z) })
    }
    return out.sort((a, b) => a.d - b.d)
  }, id)
  let i = 0
  for (const q of pts) {
    const s = await ev((id) => { const s = window.__oth.survey.state(id); return { e: s.explored, need: s.need.explore } }, id)
    if (s.e >= s.need + 0.005) return { hops: i, ...s }
    await ev((x, z) => { const o = window.__oth; o.physics.follow(x, z); o.car.placeAt(x, z, 0) }, q.x, q.z); await sleep(1000)
    i++
  }
  const s = await ev((id) => { const s = window.__oth.survey.state(id); return { e: s.explored, need: s.need.explore } }, id)
  return { hops: i, ...s }
}

// ---- the tower: the car 12 m out, F, walked to the ladder, F up, the survey, F down
const tower = async (id) => {
  const t = await ev((id) => { const o = window.__oth, R = o.regions, l = o.world.places.find((q) => q.id === R.list[id].tower); const c = Math.cos(l.rot), s = Math.sin(l.rot), z = 3.4; return { name: l.name, x: l.x, z: l.z, fx: l.x + z * s, fz: l.z + z * c, ox: l.x + 15 * s, oz: l.z + 15 * c } }, id)
  await putCar(t.ox, t.oz, t.fx, t.fz); await sleep(1500)
  await clear()
  await press('KeyF')
  if (!(await p.waitForFunction(() => window.__oth.onFoot && window.__oth.hero.state === 'move', { timeout: 15000, polling: 200 }).then(() => true, () => false))) return `${t.name}: could not get out of the car`
  await sleep(800)
  const w = await walkTo(t.fx, t.fz, 0.9, /Climb/)
  if (!w || !/Climb/.test(w.prompt)) {
    const near = await ev(() => { const o = window.__oth; return { hero: [o.hero.pos.x, o.hero.pos.y, o.hero.pos.z].map(Math.round), prompt: document.querySelector('.oth-prompt')?.textContent } })
    await shot(`stuck_ladder_${id}`)
    return `${t.name}: no "Climb" at its ladder (${JSON.stringify(w)} ${JSON.stringify(near)})`
  }
  await press('KeyF')
  for (let k = 0; k < 120 && !(await st()).unlocked.includes(id); k++) await sleep(500)
  if (!(await st()).unlocked.includes(id)) { const s = await st(); await shot(`stuck_survey_${id}`); return `${t.name}: climbed but not surveyed (${JSON.stringify(s)} note ${JSON.stringify(await ev((id) => window.__oth.survey.state(id), id))})` }
  await sleep(2500); await shot(`tower_${id}`)
  await clear()
  for (let k = 0; k < 40; k++) { const s = await st(); if (/Climb down/.test(s.prompt)) break; await sleep(500) }
  await press('KeyF')
  for (let k = 0; k < 60 && (await st()).climb; k++) await sleep(500)
  await sleep(1000)
  if (!(await inCar())) return `${t.name}: surveyed, but could not get back in the car`
  return 'ok'
}

// ---- the regions, nearest locked first (the objective's own order)
const ONLY = process.env.ONLY ? process.env.ONLY.split(',').map(Number) : null
const order = async () => ev(() => { const o = window.__oth, R = o.regions, p = o.car.pos; return R.list.filter((r) => !R.unlocked.has(r.id)).map((r) => { const t = R.towerAt(r); return { id: r.id, name: r.name, d: Math.hypot(t.x - p.x, t.z - p.z) } }).sort((a, b) => a.d - b.d) })
if (await ev(() => !!window.__oth.paused || !![...document.querySelectorAll('button')].find((b) => b.offsetParent && /^Resume/.test(b.textContent.trim())))) { await ev(() => [...document.querySelectorAll('button')].find((b) => b.offsetParent && /^Resume/.test(b.textContent.trim()))?.click()); await sleep(500) }
await clear()
if (!(await inCar())) stuck('the host is on foot and could not get back in the car')
for (let guard = 0; guard < 20; guard++) {
  const left = (await order()).filter((r) => !ONLY || ONLY.includes(r.id))
  if (!left.length) break
  const r = left[0]
  const t0 = Date.now()
  await fixCar()
  console.log(`\n== ${r.name} (${r.id}) — ${Math.round(r.d)} m off · objective: ${(await st()).obj}`)
  const note = await ev((id) => window.__oth.survey.state(id), r.id)
  console.log(`  note asks ${note.need.places} places (${note.found.length} found) and ${Math.round(note.need.explore * 100)} % of its land (${Math.round(note.explored * 100)} %)`)
  // places, nearest the tower first, till the note has enough
  const cands = await ev((id) => { const o = window.__oth, R = o.regions, t = R.towerAt(R.list[id]), lm = o.world.landmarks; return o.world.places.filter((l) => !R.ofTower(l.id) && R.of(l.x, l.z).id === id && !lm.found.has(l.id) && l.kind !== 'shop' && l.kind !== 'fuel').map((l) => ({ id: l.id, name: l.name, kind: l.kind, x: l.x, z: l.z, d: Math.hypot(l.x - t.x, l.z - t.z) })).sort((a, b) => a.d - b.d) }, r.id)
  for (const l of cands) {
    const s = await ev((id) => window.__oth.survey.state(id), r.id)
    if (s.placesDone) break
    const res = await visit(l)
    console.log(`  place ${l.name} (${l.kind}, ${Math.round(l.d)} m from the tower): ${res}`)
    if (/NOT FOUND|no circle/.test(res)) { stuck(`${r.name}: ${l.name} (${l.kind}) at (${Math.round(l.x)}, ${Math.round(l.z)}) — ${res}`); await shot(`stuck_place_${l.id}`) }
  }
  const ex = await explore(r.id)
  console.log(`  explored ${Math.round(ex.e * 100)} % of ${Math.round(ex.need * 100)} % in ${ex.hops} stops`)
  const s = await ev((id) => window.__oth.survey.state(id), r.id)
  if (!s.done) { stuck(`${r.name}: its note can't be completed — ${JSON.stringify({ found: s.found.length, need: s.need, explored: s.explored })}`); if (ONLY) continue; break }
  const tw = await tower(r.id)
  console.log(`  tower: ${tw} (${((Date.now() - t0) / 1000).toFixed(0)} s) — ${JSON.stringify(await st())}`)
  if (tw !== 'ok') { stuck(`${r.name}: ${tw}`); if (!/back in the car/.test(tw)) break }
}
const end = await st()
console.log(`\nunlocked ${end.unlocked.length} / 15: ${JSON.stringify(end.unlocked)} · ${end.coins} ◆ · objective: ${end.obj}`)
console.log(`issues (${issues.length}):`, JSON.stringify(issues, null, 1))
console.log('page errors:', errs.length, errs.slice(0, 5))
await b.disconnect()
