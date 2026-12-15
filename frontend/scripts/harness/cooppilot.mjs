// cooppilot.mjs [outDir] — THE HIRED PILOT IN CO-OP (2026-12-15 — docs/PLAN_pilot.md §7; the user: "this will work in
// solo and co-op, but with the pilot all 4 can't get in the plane, and the plane disappears only if all 4 are at least
// 500 m away"): four players by his chair on Stillwater Field. Asha hires him (300 ◆, hers to keep): the others see him
// at the controls and are offered a seat; Ravi and Kiran climb in, Devi is told it's full (three players — he has the
// fourth seat); GO NOW; everyone's game has the plane where Asha's flies it; Ravi asks him to land; Kiran jumps with a
// parachute; landed, out; the plane stays while ANY player is within 500 m and goes home when all are away. Then its
// keeper leaving in flight (another game flies it on and lands it) and a newcomer seeing it where it stands.
// Needs the server (127.0.0.1:5280 — cargo run --release) and the dev server.   env: PORT (5200), TIER (low)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const dir = process.argv[2] || 'vg/cooppilot'
fs.mkdirSync(dir, { recursive: true })
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const BASE = `http://localhost:${process.env.PORT || 5200}`
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (c, w, d = '') => { console.log(`${c ? 'PASS' : 'FAIL'}  ${w}${d !== '' ? `  (${d})` : ''}`); if (!c) ok = false; return c }
const api = async (method, path, body, token) => { const r = await fetch(BASE + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined }); if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${await r.text()}`); return r.json() }
const browsers = [], errs = []
const open = async (acct, id, who) => {
  const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 600000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--window-size=960,540', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], defaultViewport: { width: 960, height: 540 } })
  browsers.push(b)
  const p = await b.newPage()
  p.on('pageerror', (e) => { if (!/AudioContext/.test(e.message)) errs.push(`[${who}] ${e.message}`) })
  await p.evaluateOnNewDocument((a) => localStorage.setItem('overhill.player.v1', JSON.stringify(a)), acct)
  await p.goto(`${BASE}/?coop=${id}&pilot=1&tier=${process.env.TIER || 'low'}&save=0&hour=12&weather=clear&sound=0&tips=0&tour=0&solorace=0&events=0&companion=off&intro=0`, { waitUntil: 'load', timeout: 180000 })
  await p.waitForFunction(() => window.__oth?.ready && window.__oth.coop && !window.__oth.coop.session.closed, { timeout: 240000, polling: 500 })
  await sleep(2500)
  return { p, b, who }
}
const st = (P) => P.evaluate(() => { const o = window.__oth, P = o.pilot, S = o.coop?.session; return { ...P.info, near: P.near, rideNear: P.rideNear, aboard: P.aboard, others: P.others, card: P.card, btns: P.btns, coins: o.journal.coins, seat: o.passenger?.seat ?? 0, onFoot: o.onFoot, hero: [o.hero.pos.x, o.hero.pos.y, o.hero.pos.z].map((v) => +v.toFixed(1)), taxi: S?.taxi ? { sid: S.taxi.sid, state: S.taxi.state } : null, me: S?.me.sid, seats: S ? [...S.seats].filter(([, v]) => v.to === 1e9).map(([k, v]) => `${k}:${v.seat}`).sort().join(' ') : '' } })
const put = (P, x, z, h = 0) => P.evaluate((x, z, h) => { const o = window.__oth; o.physics?.follow?.(x, z); o.hero.appear(x, z, h); o.footCam?.() }, x, z, h)
const until = async (P, f, ms = 20000, arg) => { try { await P.waitForFunction(f, { timeout: ms, polling: 200 }, arg); return true } catch { return false } }
const toasts = (P) => P.evaluate(() => [...document.querySelectorAll('.oth-toast, .oh-toast')].map((e) => e.textContent).join(' | '))
try {
  const names = ['Asha', 'Ravi', 'Kiran', 'Devi']
  const accts = []
  for (const n of names) accts.push(await api('POST', '/v1/players', { name: n }))
  const W = await api('POST', '/v1/worlds', { name: 'Pilot test', visibility: 'invite', map: 'valley' }, accts[0].token)
  for (const a of accts.slice(1)) await api('POST', '/v1/worlds/join', { code: W.code }, a.token)
  const pages = []
  for (let i = 0; i < 4; i++) pages.push(await open(accts[i], W.id, names[i]))
  const [A, R, K, D] = pages.map((x) => x.p)
  const all = [A, R, K, D]
  // everyone on foot, by the home strip — he and his plane are made
  for (const P of all) { await P.evaluate(() => window.__oth.foot()); await until(P, () => window.__oth.onFoot && window.__oth.hero.state === 'move', 30000) }
  for (let i = 0; i < 4; i++) await put(all[i], 5356 + i * 3, -1564)
  for (const P of all) await until(P, () => window.__oth.pilot.info?.loaded, 120000)
  await sleep(2000)
  const c = (await st(A)).chair, h0 = (await st(A)).home
  const fx = Math.sin(c.a), fz = Math.cos(c.a)

  console.log('\n— 1 · everyone sees him in his chair —')
  for (let i = 0; i < 4; i++) { const s = await st(all[i]); check(s.state === 'chair' && Math.hypot(s.x - h0.x, s.z - h0.z) < 1 && s.taxi === null, `${names[i]}: in his chair, his plane by the yard, nobody keeps it`, `${s.state} ${s.x}, ${s.z}`) }
  // Asha in front of him; the others by his plane's right side (their doors)
  await put(A, c.x + fx * 2.2, c.z + fz * 2.2, c.a)
  const side = (i) => put(all[i], h0.x + Math.cos(h0.course) * (3.2 + i * 0.9), h0.z - Math.sin(h0.course) * (3.2 + i * 0.9), 0)
  for (let i = 1; i < 4; i++) await side(i)
  await sleep(2500)

  console.log('\n— 2 · Asha hires him: hers to keep, the others offered a seat —')
  await A.evaluate(() => { window.__oth.journal.coins = 1000 })
  await A.keyboard.press('KeyF'); await sleep(600)
  let a = await st(A)
  check(/hire · 300/i.test(a.card ?? ''), 'Asha: TALK → his card', a.card)
  await A.keyboard.press('KeyY')
  await until(A, () => window.__oth.pilot.aboard, 15000)
  await sleep(800); a = await st(A)
  check(a.aboard && a.coins === 700 && a.state === 'boarding' && a.keeper && a.taxi?.sid === a.me, 'Asha: 300 ◆ paid, aboard, he waits for the others, the plane hers to keep', JSON.stringify({ state: a.state, keeper: a.keeper, coins: a.coins, seat: a.seat, wait: a.wait }))
  check(/boarding/i.test(a.card ?? '') && a.btns[0]?.t === 'Go now', 'Asha: the card counts down, GO NOW', a.card)
  for (let i = 1; i < 4; i++) { await until(all[i], () => window.__oth.pilot.info.state === 'boarding', 8000); const s = await st(all[i]); check(s.state === 'boarding' && !s.keeper && s.taxi?.sid === a.me && s.rideNear, `${names[i]}: he is at the controls, a seat offered by his plane`, JSON.stringify({ state: s.state, keeper: s.keeper, rideNear: s.rideNear, wait: s.wait })) }
  await R.screenshot({ path: `${dir}/1-boarding-ravi.png` })

  console.log('\n— 3 · Ravi and Kiran climb in; Devi: full (three players — the pilot has the fourth seat) —')
  await R.keyboard.press('KeyF'); await until(R, () => window.__oth.pilot.aboard, 12000)
  await K.keyboard.press('KeyF'); await until(K, () => window.__oth.pilot.aboard, 12000)
  await sleep(800)
  const r = await st(R), k = await st(K)
  check(r.aboard && k.aboard && new Set([a.seat, r.seat, k.seat]).size === 3, 'Ravi and Kiran aboard, three different seats', `seats ${a.seat} ${r.seat} ${k.seat}`)
  await D.keyboard.press('KeyF'); await sleep(2500)
  let d = await st(D)
  check(!d.aboard && d.onFoot, 'Devi: no seat — his plane is full', await toasts(D))
  check(d.seats.split(' ').length === 3 && d.others === 3, 'Devi: sees the three sat in it', d.seats)
  const drawn = await D.evaluate(() => { const o = window.__oth, R = o.coop.remotes; let n = 0; for (const [sid, v] of o.coop.session.seats) if (v.to === 1e9 && R.avatars.get(sid)?.hero?.seated) n++; return n })
  check(drawn === 3, 'Devi: the three drawn seated in his plane', drawn)
  await D.screenshot({ path: `${dir}/2-full-devi.png` })

  console.log('\n— 4 · GO NOW (asked by Ravi, a passenger): off, the same plane in every game —')
  await R.keyboard.press('KeyY')
  for (const P of all) await until(P, () => window.__oth.pilot.info.state === 'flying', 10000)
  check((await Promise.all(all.map(st))).every((s) => s.state === 'flying'), 'everyone: he is on his way')
  await until(A, () => ['climb', 'cruise'].includes(window.__oth.pilot.info.phase), 180000)
  await sleep(5000)
  {
    const [sa, sr, sk, sd] = await Promise.all(all.map(st))
    const off = [sr, sk, sd].map((s) => Math.hypot(s.x - sa.x, s.z - sa.z, s.y - sa.y))
    check(off.every((v) => v < 25) && sa.agl > 5, `in the climb (${sa.agl} m up at ${sa.v} m/s): the others' games have it within 25 m of Asha's`, off.map((v) => v.toFixed(1)).join(' '))
    check(sr.dest === sa.dest && sk.dest === sa.dest, `bound for ${sa.dest} in every game`, `${sr.dest} / ${sk.dest}`)
  }
  // a passenger's ride: the plane's steps from frame to frame in Ravi's game (3 s) — no jumps
  {
    const j = await R.evaluate(() => new Promise((done) => { const o = window.__oth; let last = null, worst = 0, n = 0, t0 = performance.now(); const f = () => { const i = o.pilot.info, t = performance.now(); if (last) { const d = Math.hypot(i.x - last.x, i.z - last.z, i.y - last.y), want = i.v * (t - last.t) / 1000; worst = Math.max(worst, Math.abs(d - want)); n++ } last = { x: i.x, y: i.y, z: i.z, t }; if (t - t0 < 3000) requestAnimationFrame(f); else done({ worst: +worst.toFixed(2), n }) }; requestAnimationFrame(f) }))
    check(j.worst < 1.6, `Ravi's ride: the plane moves evenly (the worst step ${j.worst} m off its speed over ${j.n} frames)`)
  }
  await R.screenshot({ path: `${dir}/3-climb-ravi.png` })
  await D.screenshot({ path: `${dir}/3-climb-devi.png` })

  console.log('\n— 5 · Kiran jumps with a parachute; Ravi asks him to land —')
  await until(A, () => ['cruise', 'downwind'].includes(window.__oth.pilot.info.phase), 240000)
  await sleep(1500)
  await K.evaluate(() => { window.__oth.journal.chutes = 1 })
  await K.keyboard.press('KeyF'); await sleep(3000)
  const kj = await K.evaluate(() => { const o = window.__oth; return { aboard: o.pilot.aboard, up: +(o.hero.pos.y - o.height(o.hero.pos.x, o.hero.pos.z)).toFixed(0) } })
  check(!kj.aboard && kj.up > 20, 'Kiran: out under his parachute', JSON.stringify(kj))
  a = await st(A)
  check(a.seats.split(' ').length === 2 && a.state === 'flying', 'Asha: Kiran\'s seat is empty, he flies on', a.seats)
  const before = a.dest
  await R.keyboard.press('KeyY')
  await until(A, () => window.__oth.pilot.info.asked, 8000)
  await sleep(800)
  {
    const [sa, sr, , sd] = await Promise.all(all.map(st))
    check(sa.asked && sr.asked && sd.asked, `Ravi asks him to land: Asha's game takes her down, every game told (was bound for ${before}, now ${sa.dest})`, `${sa.asked} ${sr.asked} ${sd.asked}`)
    check(/landing at/i.test(sr.card ?? '') && /landing at/i.test(sa.card ?? ''), 'the cards: LANDING AT …', sr.card)
  }

  console.log('\n— 6 · landed: out; the plane stays while anyone is near, home when all are 500 m away —')
  for (let t = 0; t < 1500; t += 4) { await A.evaluate(() => window.__oth.pilot.skip(4)); await sleep(150); const s = await st(A); if (s.phase === 'final' || s.phase === 'rollout' || s.phase === 'stopped') break }
  await until(A, () => window.__oth.pilot.info.state === 'stood' && !window.__oth.pilot.info.moving, 240000)
  for (const P of all) await until(P, () => window.__oth.pilot.info.state === 'stood', 10000)
  await sleep(1500)
  {
    const ss = await Promise.all(all.map(st))
    check(ss.every((s) => s.state === 'stood'), 'everyone: landed and stood', ss.map((s) => s.state).join(' '))
    check(ss.slice(1).every((s) => Math.hypot(s.x - ss[0].x, s.z - ss[0].z) < 3), 'the plane at the same place in every game', ss.map((s) => `${s.x},${s.z}`).join(' | '))
    const strip = await A.evaluate(() => { const o = window.__oth, i = o.pilot.info; let best = null; for (const l of o.world.landmarks.list) if (l.kind === 'airstrip') { const d = Math.hypot(l.x - i.x, l.z - i.z); if (!best || d < best.d) best = { name: l.name, d: Math.round(d) } } return best })
    check(strip.d < 270 && ss[0].agl < 3, `stopped on ${strip.name} (${strip.d} m from its middle)`)
  }
  await A.screenshot({ path: `${dir}/4-landed-asha.png` })
  await A.keyboard.press('KeyF'); await R.keyboard.press('KeyF')
  await until(A, () => !window.__oth.pilot.aboard && window.__oth.onFoot && window.__oth.hero.state === 'move', 30000)
  await until(R, () => !window.__oth.pilot.aboard && window.__oth.onFoot && window.__oth.hero.state === 'move', 30000)
  await sleep(1000)
  a = await st(A); d = await st(D)
  check(!a.aboard && a.seats === '' && d.seats === '', 'Asha and Ravi out: the seats empty in every game', `${a.seats}|${d.seats}`)
  // one by one 600 m off: it stays while ANY of the four is within 500 m, and goes home with the last
  await until(K, () => window.__oth.onFoot && window.__oth.hero.state === 'move', 240000)
  const P0 = await st(A)
  const dist = async () => (await Promise.all(all.map(st))).map((s) => Math.round(Math.hypot(s.hero[0] - P0.x, s.hero[2] - P0.z)))
  console.log('  from the plane (m):', (await dist()).join(' '))
  // (Devi and Kiran set by it too — whoever is not: the rule is everyone's)
  await put(K, P0.x + 30, P0.z + 30); await put(D, P0.x - 30, P0.z + 30); await sleep(2500)
  const order = [[A, 'Asha', 600, 0], [R, 'Ravi', -600, 0], [K, 'Kiran', 0, 600]]
  for (const [P, name, dx, dz] of order) {
    await put(P, P0.x + dx, P0.z + dz)
    await sleep(4500)
    const ss = await Promise.all(all.map(st))
    check(ss.every((s) => s.state === 'stood'), `${name} 600 m off, others still by it: plane and pilot stay`, ss.map((s) => s.state).join(' '))
  }
  await put(D, P0.x, P0.z - 600)
  for (const P of all) await until(P, () => window.__oth.pilot.info.state === 'chair', 15000)
  {
    const ss = await Promise.all(all.map(st))
    check(ss.every((s) => s.state === 'chair' && Math.hypot(s.x - h0.x, s.z - h0.z) < 1 && s.taxi === null), 'all four 500 m away: plane and pilot back at his place, in every game', ss.map((s) => s.state).join(' '))
  }

  console.log('\n— 7 · its keeper leaves in flight: another game flies it on and lands it —')
  await put(R, c.x + fx * 2.2, c.z + fz * 2.2, c.a)
  await put(A, h0.x + Math.cos(h0.course) * 3.4, h0.z - Math.sin(h0.course) * 3.4, 0)
  await sleep(3000)
  await R.evaluate(() => { window.__oth.journal.coins = 1000 })
  await R.keyboard.press('KeyF'); await sleep(600); await R.keyboard.press('KeyY')
  await until(R, () => window.__oth.pilot.aboard, 15000)
  await until(A, () => window.__oth.pilot.rideNear, 8000)
  await A.keyboard.press('KeyF'); await until(A, () => window.__oth.pilot.aboard, 12000)
  let r2 = await st(R); a = await st(A)
  check(r2.aboard && r2.keeper && a.aboard && !a.keeper, 'Ravi hired him (his to keep), Asha aboard', JSON.stringify({ r: [r2.aboard, r2.keeper], a: [a.aboard, a.keeper] }))
  await R.keyboard.press('KeyY')
  await until(R, () => ['cruise', 'downwind'].includes(window.__oth.pilot.info.phase), 240000)
  await sleep(1500)
  const at0 = await st(A)
  await pages[1].b.close(); browsers.splice(browsers.indexOf(pages[1].b), 1)
  await until(A, () => window.__oth.pilot.info.keeper, 15000)
  await sleep(3000)
  a = await st(A)
  check(a.keeper && a.taxi?.sid === a.me && a.state === 'flying' && a.aboard && Math.hypot(a.x - at0.x, a.z - at0.z) > 60, 'Ravi gone: the plane is Asha\'s to keep, flying on, she still aboard', JSON.stringify({ keeper: a.keeper, state: a.state, phase: a.phase, moved: Math.hypot(a.x - at0.x, a.z - at0.z).toFixed(0), agl: a.agl }))
  d = await st(D)
  check(d.state === 'flying' && d.taxi?.sid === a.me && Math.hypot(d.x - a.x, d.z - a.z) < 60, 'Devi: sees it fly on, kept by Asha', JSON.stringify({ state: d.state, off: Math.hypot(d.x - a.x, d.z - a.z).toFixed(0) }))
  let low = Infinity
  for (let t = 0; t < 1500; t += 4) { await A.evaluate(() => window.__oth.pilot.skip(4)); await sleep(150); const s = await st(A); if (s.phase !== 'final' && s.phase !== 'rollout' && s.phase !== 'stopped') low = Math.min(low, s.agl); if (s.phase === 'rollout' || s.phase === 'stopped') break }
  await until(A, () => window.__oth.pilot.info.state === 'stood' && !window.__oth.pilot.info.moving, 240000)
  a = await st(A)
  check(a.state === 'stood' && a.agl < 3 && low > 20 && low < 1e9, `Asha's game landed it (never under ${low.toFixed(0)} m off the final)`, `${a.state} ${a.agl}`)

  console.log('\n— 8 · a newcomer sees it where it stands —')
  const N = (await open(accts[1], W.id, 'Ravi again')).p
  await sleep(3000)
  const n = await st(N)
  check(n.state === 'stood' && Math.hypot(n.x - a.x, n.z - a.z) < 3 && n.seats !== '', 'Ravi, back in the room: the plane stood where it landed, Asha in it', JSON.stringify({ state: n.state, x: n.x, z: n.z, seats: n.seats }))
  check(errs.length === 0, 'no page errors', errs.slice(0, 4).join(' | '))
} catch (e) { console.log('FAIL  the harness itself:', e.message); ok = false } finally {
  for (const b of browsers) await b.close().catch(() => {})
}
console.log(ok ? '\nALL PASS' : '\nSOME FAILED')
process.exit(ok ? 0 : 1)
