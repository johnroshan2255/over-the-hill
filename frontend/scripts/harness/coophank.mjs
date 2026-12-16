// coophank.mjs [outDir] — CALL HANK IN CO-OP (2026-12-12 — docs/PLAN_hank.md §3; the user: "same for solo and coop"):
// Asha calls Hank to her hurt car far from a garage; Ravi, parked by her, sees his wrecker come along the road, stop,
// Hank climb out, walk to her bonnet, work, and go home — eased from the `hank` messages; her car mended in Ravi's
// game too. Then: a newcomer (Kiran) joining while Hank stands there sees him; two players' Hanks at once; Asha leaving
// with hers out — gone from the others' screens. Needs the server (scratchpad srv.sh / cargo run --release) and the dev
// server.   env: PORT (5200)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const dir = process.argv[2] || 'vg/coophank'
fs.mkdirSync(dir, { recursive: true })
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const BASE = `http://localhost:${process.env.PORT || 5200}`
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (c, w, d = '') => { console.log(`${c ? 'PASS' : 'FAIL'}  ${w}${d !== '' ? `  (${d})` : ''}`); if (!c) ok = false; return c }
const api = async (method, path, body, token) => { const r = await fetch(BASE + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined }); const j = await r.json().catch(() => null); if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${JSON.stringify(j)}`); return j }
const browsers = [], errs = []
const direct = async (acct, id, who) => {
  const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 240000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--window-size=960,540', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], defaultViewport: { width: 960, height: 540 } })
  browsers.push(b)
  const p = await b.newPage()
  p.on('pageerror', (e) => { if (!/AudioContext/.test(e.message)) errs.push(`[${who}] ${e.message}`) })
  await p.evaluateOnNewDocument((a) => localStorage.setItem('overhill.player.v1', JSON.stringify(a)), acct)
  await p.goto(`${BASE}/?coop=${id}&tier=low&save=0&hour=14&sound=0&tips=0&tour=0&solorace=0&events=0`, { waitUntil: 'load' })
  await p.waitForFunction(() => window.__oth?.ready && window.__oth.coop && !window.__oth.coop.session.closed, { timeout: 240000, polling: 500 })
  await sleep(2500)
  return { p, b }
}
const info = (P) => P.evaluate(() => window.__oth.hank.info)
const ghostOf = (P, sid) => P.evaluate((sid) => window.__oth.hank.ghosts.find((g) => g.sid === sid) ?? null, sid)
try {
  const asha = await api('POST', '/v1/players', { name: 'Asha' }), ravi = await api('POST', '/v1/players', { name: 'Ravi' }), kiran = await api('POST', '/v1/players', { name: 'Kiran' })
  const W = await api('POST', '/v1/worlds', { name: 'Hank test', visibility: 'invite' }, asha.token)
  await api('POST', '/v1/worlds/join', { code: W.code }, ravi.token)
  await api('POST', '/v1/worlds/join', { code: W.code }, kiran.token)
  const { p: A } = await direct(asha, W.id, 'Asha'), { p: R } = await direct(ravi, W.id, 'Ravi')
  const sidA = await A.evaluate(() => window.__oth.coop.session.me.sid), sidR = await R.evaluate(() => window.__oth.coop.session.me.sid)
  // (both cars on a road ~700 m+ from a garage: Asha's at the spot, Ravi's 14 m on, across the road)
  const s = await A.evaluate(() => window.__oth.hank.roadSpot(700, 1400))
  console.log(`  the spot: road node ${s.i}, ${s.d} m from ${s.garage}`)
  await A.evaluate((s) => window.__oth.car.placeAt(s.x, s.z, 0), s)
  await R.evaluate((s) => window.__oth.car.placeAt(s.x + 10, s.z + 10, 0), s)
  await sleep(6000)
  await A.evaluate(() => { const o = window.__oth; o.car.damage.repair(); o.car.damage.hit(0, 0.6, -2.1, 0, 0, 1, 12, 'crash'); o.giveCoins(3000) })
  await sleep(1500)
  const hurtThere = await R.evaluate((sid) => { const d = window.__oth.coop.remotes.avatars.get(sid)?.car.damage; return d ? !d.whole : null }, sidA)
  console.log(`  Asha's car hurt in Ravi's game: ${hurtThere}`)

  console.log('\n— 1 · Asha calls Hank: Ravi sees him come —')
  await A.evaluate(() => window.__oth.hank.call())
  await sleep(1000)
  check((await info(A)).state === 'coming', 'Asha: Hank is coming')
  // (Ravi's car moved onto Hank's road, 12 m before Asha's — his truck must stop short of it, not drive through it)
  const blk = await A.evaluate(() => window.__oth.hank.along(12))
  await R.evaluate((b) => window.__oth.car.placeAt(b.x, b.z, b.h), blk)
  console.log('  Ravi parked on the way in:', JSON.stringify(blk))
  await R.waitForFunction((sid) => window.__oth.hank.ghosts.some((g) => g.sid === sid && g.loaded), { timeout: 30000, polling: 300 }, sidA).catch(() => {})
  let g = await ghostOf(R, sidA)
  check(!!g && g.loaded, 'Ravi: her Hank drawn (the truck and him)', JSON.stringify(g))
  // (how far Ravi's truck is off the line hers drove — her trail, every 0.2 s —, and how far behind her it is: the
  //  messages' trip and the two games' frames between — as any player's car is drawn)
  const trail = []
  let off = 0, lag = 0, n = 0
  for (let i = 0; i < 160; i++) {
    const [a, gg] = await Promise.all([info(A), ghostOf(R, sidA)])
    if (a.state !== 'coming' || !gg) break
    trail.push([a.x, a.z])
    if (trail.length > 3 && gg.drawn !== undefined) {
      let best = 1e9
      for (let k = 1; k < trail.length; k++) {
        const [x0, z0] = trail[k - 1], [x1, z1] = trail[k], dx = x1 - x0, dz = z1 - z0, L2 = dx * dx + dz * dz
        const t = L2 > 0 ? Math.max(0, Math.min(1, ((gg.x - x0) * dx + (gg.z - z0) * dz) / L2)) : 0
        best = Math.min(best, Math.hypot(x0 + dx * t - gg.x, z0 + dz * t - gg.z))
      }
      off = Math.max(off, best); lag = Math.max(lag, Math.hypot(a.x - gg.x, a.z - gg.z)); n++
    }
    await sleep(200)
  }
  check(n > 10 && off < 2.5, `Ravi's truck on the line hers drove (${n} looks)`, `worst ${off.toFixed(2)} m off it`)
  check(lag < 15, 'and close behind her (≤ ~1 s at 12 m/s)', `worst ${lag.toFixed(1)} m`)

  console.log('\n— 2 · at her bonnet: Ravi sees him out, at work —')
  await A.waitForFunction(() => window.__oth.hank.info.state === 'ready', { timeout: 180000, polling: 500 }).catch(() => {})
  check((await info(A)).state === 'ready', 'Asha: Hank at her bonnet')
  await sleep(2500)
  const a2 = await info(A)
  {
    const rc = await A.evaluate((sid) => { const c = [...window.__oth.coop.remotes.cars()].find((q) => q.sid === sid); return c ? { x: c.pos.x, z: c.pos.z } : null }, sidR)
    const d = rc ? Math.hypot(rc.x - a2.x, rc.z - a2.z) : NaN
    check(d > 5.5, 'her truck stopped short of Ravi\'s car on its way', d.toFixed(1) + ' m between')
  }
  g = await ghostOf(R, sidA)
  check(!!g && g.afoot, 'Ravi: Hank out on foot', JSON.stringify(g))
  check(!!g && Math.hypot(a2.wx - g.x, a2.wz - g.z) > 0 && Math.hypot(a2.x - g.x, a2.z - g.z) < 2, 'Ravi: the truck where it stopped', g && Math.hypot(a2.x - g.x, a2.z - g.z).toFixed(2))
  const walkGap = await R.evaluate((sid) => { const g = window.__oth.hank.ghosts.find((q) => q.sid === sid); return g ? null : null }, sidA)
  void walkGap
  await R.evaluate((s) => { const o = window.__oth; o.camAt([s.x + 14, o.car.pos.y + 4, s.z - 6, s.x, o.car.pos.y + 1, s.z]) }, { x: a2.x, z: a2.z })
  await sleep(900)
  await R.screenshot({ path: `${dir}/1_ravi_sees.png` })
  await R.evaluate(() => window.__oth.camAt())
  await A.evaluate(() => window.__oth.hank.press('Y'))
  await R.waitForFunction((sid) => window.__oth.hank.ghosts.some((g) => g.sid === sid && g.working), { timeout: 8000, polling: 200 }, sidA).catch(() => {})
  g = await ghostOf(R, sidA)
  check(!!g && g.working, 'Ravi: Hank at work on her car')
  await sleep(6000)
  check(await A.evaluate(() => window.__oth.car.damage.whole), 'Asha: her car mended')
  const wholeThere = await R.evaluate((sid) => window.__oth.coop.remotes.avatars.get(sid)?.car.damage?.whole ?? null, sidA)
  check(wholeThere !== false, 'Ravi: her car mended there too', String(wholeThere))

  console.log('\n— 2b · Ravi buys from her Hank (2026-12-16, docs/BUGS_1215.md §6) —')
  {
    const gw = await ghostOf(R, sidA)
    // (Ravi's car by Hank — 8 m off him, hurt; Ravi in it)
    await R.evaluate((g) => { const o = window.__oth; o.car.physics.follow(g.x + 8, g.z + 6); o.car.sim.place(g.x + 8, o.height(g.x + 8, g.z + 6) + 0.6, g.z + 6, 0); o.giveCoins(3000) }, { x: gw.wx ?? gw.x, z: gw.wz ?? gw.z })
    await sleep(2500)
    await R.evaluate(() => window.__oth.car.damage.hit(0, 0.6, -2.1, 0, 0, 1, 12, 'crash'))
    await sleep(1200)
    const card = await R.evaluate(() => window.__oth.hank.card)
    check(!!card && /called him/i.test(card), 'Ravi: her Hank\'s card on his screen', card)
    if (!card) console.log('  (why)', JSON.stringify(await R.evaluate(() => { const o = window.__oth; return { friend: o.hank.friend, ghosts: o.hank.ghosts, car: [o.car.pos.x, o.car.pos.z], hank: o.hank.info.state, onFoot: o.onFoot, garage: !!o.garage } })))
    const before = await R.evaluate(() => ({ coins: window.__oth.journal.coins, kits: window.__oth.journal.kits ?? 0, cans: window.__oth.journal.cans ?? 0 }))
    const asha0 = await A.evaluate(() => window.__oth.journal.coins)
    await R.evaluate(() => window.__oth.hank.press('8'))
    await sleep(600)
    await R.evaluate(() => window.__oth.hank.press('9'))
    await sleep(600)
    const after = await R.evaluate(() => ({ coins: window.__oth.journal.coins, kits: window.__oth.journal.kits ?? 0, cans: window.__oth.journal.cans ?? 0 }))
    check(after.kits === Math.min(before.kits + 1, 3) || after.kits > before.kits, 'Ravi bought a kit from her Hank', JSON.stringify([before, after]))
    check(after.cans > before.cans, 'Ravi bought a can from her Hank', JSON.stringify([before, after]))
    check(after.coins < before.coins, 'paid from Ravi\'s own ◆', `${before.coins} → ${after.coins}`)
    await R.evaluate(() => window.__oth.hank.press('Y'))
    await sleep(6500)
    check(await R.evaluate(() => window.__oth.car.damage.whole), 'Ravi: his car mended by her Hank')
    check((await A.evaluate(() => window.__oth.journal.coins)) === asha0, 'Asha\'s ◆ untouched by his buying')
  }

  console.log('\n— 3 · a newcomer sees him standing there —')
  const { p: K } = await direct(kiran, W.id, 'Kiran')
  await K.waitForFunction((sid) => window.__oth.hank.ghosts.some((g) => g.sid === sid && g.loaded), { timeout: 30000, polling: 300 }, sidA).catch(() => {})
  const gk = await ghostOf(K, sidA)
  check(!!gk && gk.loaded && Math.hypot(a2.x - gk.x, a2.z - gk.z) < 2, 'Kiran (just in): Hank and his truck there', JSON.stringify(gk))

  console.log('\n— 4 · two Hanks at once —')
  await R.evaluate(() => { const o = window.__oth; o.car.damage.hit(0, 0.6, -2.1, 0, 0, 1, 12, 'crash'); o.giveCoins(3000) })
  await sleep(800)
  await R.evaluate(() => window.__oth.hank.call())
  await sleep(1500)
  check((await info(R)).state === 'coming', 'Ravi called his own: coming', (await info(R)).state)
  await A.waitForFunction((sid) => window.__oth.hank.ghosts.some((g) => g.sid === sid && g.loaded), { timeout: 30000, polling: 300 }, sidR).catch(() => {})
  check(!!(await ghostOf(A, sidR)), 'Asha sees Ravi\'s Hank')
  check(!!(await ghostOf(R, sidA)), 'Ravi still sees hers')
  check(!(await ghostOf(A, sidA)) && !(await ghostOf(R, sidR)), 'nobody draws their own twice')

  console.log('\n— 5 · DONE: hers goes home, gone from every screen —')
  await A.evaluate(() => window.__oth.hank.press('N'))
  await A.waitForFunction(() => window.__oth.hank.info.state === 'off', { timeout: 120000, polling: 500 }).catch(() => {})
  check((await info(A)).state === 'off', 'Asha: gone')
  await sleep(1500)
  check(!(await ghostOf(R, sidA)), 'Ravi: hers gone')
  check(!(await ghostOf(K, sidA)), 'Kiran: hers gone')

  console.log('\n— 6 · Ravi leaves with his out: gone from the others —')
  check(!!(await ghostOf(K, sidR)), 'Kiran sees Ravi\'s Hank first')
  await browsers[1].close()
  await sleep(4000)
  check(!(await ghostOf(K, sidR)) && !(await ghostOf(A, sidR)), 'Ravi gone: his Hank gone from Asha\'s and Kiran\'s')

  check(errs.length === 0, 'no page errors', errs.slice(0, 4).join(' | '))
} catch (e) { console.log('ERROR', e.stack || e); ok = false }
for (const b of browsers) await b.close().catch(() => {})
console.log(ok ? '\nALL PASS' : '\nSOME FAILED')
process.exit(ok ? 0 : 1)
