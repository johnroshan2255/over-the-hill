// coophost.mjs [outDir] — CO-OP: A NEWCOMER SET DOWN BY THE HOST (2026-12-09 — the user: "in multiplayer he will spawn
// near the host in public or in private"; main.ts byHost — it was the start's four bays by the lake):
//   1 PRIVATE (invite-only): the host comes alone and drives off — put 300 m from the start, by the shack —; then three
//     join AT THE SAME MOMENT: each one's car within 30 m of the host's, facing about the host's way, none overlapping
//     another box to box (each tried its own place first — the server's `bay`), every car standing on the ground
//   2 PUBLIC (find a public session): the room's host as the server says; a newcomer set down by them
//   1b ON THE KNOLL (2026-12-11 — the knoll's pad, start.ts `crown`): three join a host who stays where a game starts;
//     each set down by the host, then LEFT ALONE 10 s — none moves more than 0.5 m (they slid 5–38 m off its rock)
//   1c ALL FOUR AT THE SAME MOMENT (2026-12-15): nobody there first — one hosts and stays, three set down round them
//   1d ANYWHERE ON THE MAP (2026-12-15): the host at a garage, a tower, in a wood, on the island (WHERE=) — three join at once
//   (every car, each time: in no tree, rock, wall or water — the game's own queries; ≥ 1.8 m from every other, box to box)
//   3 SOLO: a new game on the road under Fork Lookout (start.ts spawn), 09:00
//   (ONLY=1b,1c: those parts alone; TRACE=1: each car's path printed)
// Needs the server (cd backend && cargo run) and the dev server.   env: BASE (http://localhost:5200), Q (more of the query, e.g. knollpad=0)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const out = process.argv[2] ?? 'coophost'
fs.mkdirSync(out, { recursive: true })
const BASE = process.env.BASE ?? `http://localhost:${process.env.PORT || 5200}`
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (c, what) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${what}`); if (!c) ok = false; return c }
const api = async (method, path, body, token) => {
  const r = await fetch(BASE + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined })
  const j = await r.json().catch(() => null)
  return { s: r.status, j }
}
const errs = [], browsers = []
const launch = async (w = 640, h = 360) => {
  const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', acceptInsecureCerts: true, protocolTimeout: 240000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', `--window-size=${w},${h}`, '--mute-audio', '--ignore-certificate-errors', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'], defaultViewport: { width: w, height: h } })
  browsers.push(b)
  return b
}
const open = async (acct, id, who, size) => {
  const p = await (await launch(...(size ?? []))).newPage()
  p.on('pageerror', (e) => { if (/AudioContext/.test(e.message)) return; errs.push(`${who}: ${e.message}`); console.log(`[${who} pageerror]`, e.message) })
  p.on('console', (m) => { if (process.env.TRACE && (m.type() === 'warning' || m.type() === 'error')) console.log(`   [${who} console.${m.type()}] ${m.text().slice(0, 200)}`) })
  if (acct) await p.evaluateOnNewDocument((a) => localStorage.setItem('overhill.player.v1', JSON.stringify(a)), acct)
  // (TRACE=1: our car every 100 ms from the moment it exists — where, how fast, who hosts, our bay)
  if (process.env.TRACE) await p.evaluateOnNewDocument(() => { window.__tr = []; const t0 = performance.now(); setInterval(() => { const o = window.__oth; if (!o?.car?.sim) return; const P = o.car.pos, S = o.coop?.session; window.__tr.push([Math.round(performance.now() - t0), +P.x.toFixed(1), +P.y.toFixed(1), +P.z.toFixed(1), +o.car.speedKmh.toFixed(1), S?.host ?? -1, S?.bay ?? -1, o.coop ? o.coop.remotes.occupied().length : -1]) }, 100) })
  await p.goto(`${BASE}/?${id ? `coop=${id}&` : ''}tier=low&save=0&tour=0&tips=0&solorace=0${process.env.Q ? `&${process.env.Q}` : ""}`, { waitUntil: 'load' })
  await p.waitForFunction((co) => window.__oth?.ready && window.__oth.car?.sim && (!co || (window.__oth.coop && !window.__oth.coop.session.closed)), { timeout: 300000, polling: 500 }, !!id)
  return p
}
/** on page p: who hosts, our bay, where our car is, its heading and how far it stands off the ground; the others' gaps */
/** every car of `L` on free ground: in no tree, no solid, no water */
const freeGround = (L, what) => check(L.every((l) => !l.tree && !l.solid && !l.wet), `${what}: no car in a tree, a rock, a wall or water${L.some((l) => l.tree || l.solid || l.wet) ? ` (${L.map((l) => [l.tree && 'tree', l.solid && 'solid', l.wet && 'wet'].filter(Boolean).join('+') || 'ok').join(', ')})` : ''}`)
const look = (p) => p.evaluate(() => {
  const o = window.__oth, h = o.car.half, me = { x: o.car.pos.x, z: o.car.pos.z, r: Math.hypot(h.x, h.z), h: o.car.sim.heading, hx: h.x, hz: h.z }
  const others = o.coop ? o.coop.remotes.occupied().filter((q) => q.hx !== undefined) : []
  // (in a tree: a trunk within the box's circle; in a solid: the column over its box and 0.2 m round it — a rock, a wall, a prop, a deck: the engine's own world, stepped with it;
  //  wet: open water or a wetland under its middle)
  const map = o.world.map
  return { sid: o.coop?.session.me.sid ?? 0, host: o.coop?.session.host ?? 0, bay: o.coop?.session.bay ?? null, x: me.x, z: me.z, y: o.car.pos.y, ground: o.height(me.x, me.z), h: me.h, others: others.length, gaps: others.map((q) => o.footGap(me, q)),
    tree: o.world.trees.nearestIndex(me.x, me.z, Math.max(h.x, 1), 0) >= 0, solid: !o.columnWorld(me.x, me.z, me.h, h.x + 0.2, h.z + 0.2), wet: map.waterAt(me.x, me.z) !== null || map.drowned(me.x, me.z) }
})
const angle = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)))
const SHACK = { x: -330, z: -1200, h: -1.9 }

const ONLY = process.env.ONLY, run = (k) => !ONLY || ONLY.split(',').includes(k)
// ================================================================ 1 private
const names = ['Host', 'Ravi', 'Meera', 'Arjun']
if (run('1')) {
console.log('\n— 1 · private: three join a host who drove off —')
const accts = []
for (const n of names) accts.push((await api('POST', '/v1/players', { name: n })).j)
const W = (await api('POST', '/v1/worlds', { name: 'Host test', visibility: 'invite' }, accts[0].token)).j
for (const a of accts.slice(1)) await api('POST', '/v1/worlds/join', { code: W.code }, a.token)
const host = await open(accts[0], W.id, 'Host')
await host.waitForFunction(() => window.__oth.coop.session.host !== 0, { timeout: 30000, polling: 200 })
check(await host.evaluate(() => window.__oth.coop.session.isHost), 'the first in hosts')
await host.evaluate((s) => window.__oth.car.placeAt(s.x, s.z, s.h), SHACK)
await sleep(3000)
const H = await look(host)
console.log(`   the host at (${H.x.toFixed(0)}, ${H.z.toFixed(0)})`)
const joiners = await Promise.all(accts.slice(1).map((a, i) => open(a, W.id, names[i + 1])))
await sleep(12000)
const L = [await look(host)]
for (let i = 0; i < 3; i++) { L.push(await look(joiners[i])); await joiners[i].screenshot({ path: `${out}/1_${names[i + 1]}.png` }) }
await host.screenshot({ path: `${out}/1_Host.png` })
for (const l of L.slice(1)) console.log(`   bay ${l.bay}: (${l.x.toFixed(1)}, ${l.z.toFixed(1)}) — ${Math.hypot(l.x - H.x, l.z - H.z).toFixed(1)} m from the host, ${(angle(l.h, H.h) * 180 / Math.PI).toFixed(0)}° off its heading, ${(l.y - l.ground).toFixed(2)} m over the ground`)
check(L.slice(1).every((l) => l.host === L[0].sid), 'every joiner knows who hosts')
check(L.slice(1).every((l) => Math.hypot(l.x - H.x, l.z - H.z) < 40), 'each joiner set down within 40 m of the host')
check(L.slice(1).every((l) => Math.cos(l.h - H.h) > 0), "each facing the host's way, or along its road that way")
check(L.every((l) => l.others === 3), `on every screen the three others drawn (${L.map((l) => l.others).join(', ')})`)
check(L.every((l) => l.gaps.every((g) => g > 1.8)), `every two cars 1.8 m apart or more, box to box (the least gap ${Math.min(...L.flatMap((l) => l.gaps)).toFixed(2)} m)`)
check(L.every((l) => l.y - l.ground > -0.5 && l.y - l.ground < 2), `every car on the ground (${L.map((l) => (l.y - l.ground).toFixed(2)).join(', ')} m over it)`)
freeGround(L, 'by the shack')
for (const b of browsers.splice(0)) await b.close()
}

// ================================================================ 1b on the knoll
if (run('1b')) {
console.log('\n— 1b · at the start: three join a host who stays where a game starts —')
  const ka = []
  for (const n of names) ka.push((await api('POST', '/v1/players', { name: n })).j)
  const KW = (await api('POST', '/v1/worlds', { name: 'Knoll test', visibility: 'invite' }, ka[0].token)).j
  for (const a of ka.slice(1)) await api('POST', '/v1/worlds/join', { code: KW.code }, a.token)
  const kh = await open(ka[0], KW.id, 'Host')
  await kh.waitForFunction(() => window.__oth.coop.session.host !== 0, { timeout: 30000, polling: 200 })
  await sleep(2000)
  const KH = await look(kh)
  console.log(`   the host at (${KH.x.toFixed(1)}, ${KH.z.toFixed(1)}) — ${Math.hypot(KH.x + 245, KH.z + 341).toFixed(1)} m from the game's start`)
  // (TRACE=1: the host's car every 250 ms from here on — a jump of more than 3 m a sample printed with its moment)
  if (process.env.TRACE) await kh.evaluate(() => { const o = window.__oth, t0 = performance.now(); let last = null; window.__hostTrace = []; setInterval(() => { const P = o.car.pos, s = [Math.round(performance.now() - t0), +P.x.toFixed(1), +P.y.toFixed(1), +P.z.toFixed(1), +o.car.speedKmh.toFixed(1)]; if (last && Math.hypot(s[1] - last[1], s[3] - last[3]) > 3) window.__hostTrace.push(['JUMP', last, s]); last = s }, 250)
    // (and every frame: a remote solid that moves more than 1.5 m in one frame, where to, and how far from our car)
    const prev = new Map(); const f = () => { for (const [sid, a] of o.coop.remotes.avatars) for (const k of ['solidCar', 'solidMe', 'solidTr']) { const b = a[k]?.body; const key = sid + k; if (!b) { prev.delete(key); continue } const t = b.translation(), q = prev.get(key); if (q && Math.hypot(t.x - q[0], t.z - q[1]) > 1.5) window.__hostTrace.push(['SOLID', Math.round(performance.now() - t0), sid, k, q.map((v) => +v.toFixed(1)), [+t.x.toFixed(1), +t.z.toFixed(1)], +Math.hypot(t.x - o.car.pos.x, t.z - o.car.pos.z).toFixed(1)]); prev.set(key, [t.x, t.z]) } requestAnimationFrame(f) }; f() })
  const kj = await Promise.all(ka.slice(1).map((a, i) => open(a, KW.id, names[i + 1])))
  await sleep(24000)   // (byHost tries for 20 s; spreadOut after)
  const before = [KH, ...(await Promise.all(kj.map(look)))]
  await sleep(10000)
  const after = [await look(kh), ...(await Promise.all(kj.map(look)))]
  for (let i = 0; i < 4; i++) console.log(`   ${names[i]}: (${after[i].x.toFixed(1)}, ${after[i].z.toFixed(1)}) — ${Math.hypot(after[i].x - KH.x, after[i].z - KH.z).toFixed(1)} m from the host, moved ${Math.hypot(after[i].x - before[i].x, after[i].z - before[i].z).toFixed(2)} m in 10 s left alone`)
  if (process.env.TRACE) for (const e of (await kh.evaluate(() => window.__hostTrace)).slice(0, 12)) console.log('   trace', JSON.stringify(e))
  if (process.env.TRACE) for (let i = 0; i < 3; i++) { const tr = await kj[i].evaluate(() => window.__tr); let last = null; console.log(`   ${names[i + 1]}'s car:`); for (const e of tr) { if (!last || Math.hypot(e[1] - last[1], e[3] - last[3]) > 0.8 || e[5] !== last[5] || e[7] !== last[7]) { console.log('     ', JSON.stringify(e)); last = e } } }
  for (let i = 0; i < 3; i++) await kj[i].screenshot({ path: `${out}/1b_${names[i + 1]}.png` })
  check(after.slice(1).every((l) => Math.hypot(l.x - KH.x, l.z - KH.z) < 40), 'each joiner set down within 40 m of the host at the start')
  check(after.every((l, i) => Math.hypot(l.x - before[i].x, l.z - before[i].z) < 0.5), 'no car moves more than 0.5 m in 10 s left alone')
  check(after.every((l) => l.gaps.every((g) => g > 1.8)), `every two cars 1.8 m apart or more (the least gap ${Math.min(...after.flatMap((l) => l.gaps)).toFixed(2)} m)`)
  freeGround(after, 'at the start')
  for (const b of browsers.splice(0)) await b.close()
}

// ================================================================ 1c all four at once
// (2026-12-15 — the user: "make sure when 4 users come no collision or crash or override happens": nobody there first —
//  whoever the server takes first hosts, and stays where a game starts; the three others set down round them)
if (run('1c')) {
console.log('\n— 1c · all four arrive at the same moment —')
  const ka = []
  for (const n of names) ka.push((await api('POST', '/v1/players', { name: n })).j)
  const KW = (await api('POST', '/v1/worlds', { name: 'At once', visibility: 'invite' }, ka[0].token)).j
  for (const a of ka.slice(1)) await api('POST', '/v1/worlds/join', { code: KW.code }, a.token)
  const pg = await Promise.all(ka.map((a, i) => open(a, KW.id, names[i])))
  await sleep(26000)   // (byHost tries for 20 s; spreadOut after)
  const before = await Promise.all(pg.map(look))
  await sleep(10000)
  const after = await Promise.all(pg.map(look))
  const hi = after.findIndex((l) => l.sid === l.host), HP = after[Math.max(0, hi)]
  for (let i = 0; i < 4; i++) console.log(`   ${names[i]}${i === hi ? ' (the host)' : ''}, bay ${after[i].bay}: (${after[i].x.toFixed(1)}, ${after[i].z.toFixed(1)}) — ${Math.hypot(after[i].x - HP.x, after[i].z - HP.z).toFixed(1)} m from the host, ${(after[i].y - after[i].ground).toFixed(2)} m over the ground, moved ${Math.hypot(after[i].x - before[i].x, after[i].z - before[i].z).toFixed(2)} m in 10 s left alone`)
  if (process.env.TRACE) for (let i = 0; i < 4; i++) { const tr = await pg[i].evaluate(() => window.__tr); let last = null; console.log(`   ${names[i]}'s car:`); for (const e of tr) { if (!last || Math.hypot(e[1] - last[1], e[3] - last[3]) > 0.8 || e[5] !== last[5] || e[7] !== last[7]) { console.log('     ', JSON.stringify(e)); last = e } } }
  for (let i = 0; i < 4; i++) await pg[i].screenshot({ path: `${out}/1c_${names[i]}.png` })
  check(hi >= 0 && after.every((l) => l.host === HP.sid), 'one of the four hosts, and all four say the same one')
  check(new Set(after.map((l) => l.bay)).size === 4, `each in a bay of its own (${after.map((l) => l.bay).join(', ')})`)
  check(Math.hypot(HP.x + 245, HP.z + 341) < 3, `the host left where a game starts (${Math.hypot(HP.x + 245, HP.z + 341).toFixed(1)} m off it)`)
  check(after.every((l) => Math.hypot(l.x - HP.x, l.z - HP.z) < 40), 'every car within 40 m of the host')
  check(after.every((l) => l.others === 3), `on every screen the three others drawn (${after.map((l) => l.others).join(', ')})`)
  check(after.every((l) => l.gaps.every((g) => g > 1.8)), `every two cars 1.8 m apart or more, box to box (the least gap ${Math.min(...after.flatMap((l) => l.gaps)).toFixed(2)} m)`)
  check(after.every((l, i) => Math.hypot(l.x - before[i].x, l.z - before[i].z) < 0.5), 'no car moves more than 0.5 m in 10 s left alone')
  check(after.every((l) => l.y - l.ground > -0.5 && l.y - l.ground < 2), 'every car on the ground')
  freeGround(after, 'all four at once')
  for (const b of browsers.splice(0)) await b.close()
}

// ================================================================ 1d anywhere on the map
// (2026-12-15 — the user: "wherever they spawn in the whole map": the host driven off to a garage's apron, a tower's
//  foot, into a wood, onto the lake's island — three join at once at each; `spotmap.mjs` asks the finder at thousands
//  of places, this the whole game at a few)
if (run('1d')) {
  for (const where of (process.env.WHERE || 'garage,tower,wood,isle').split(',')) {
    console.log(`\n— 1d · the host at a ${where}: three join at once —`)
    const ka = []
    for (const n of names) ka.push((await api('POST', '/v1/players', { name: n })).j)
    const KW = (await api('POST', '/v1/worlds', { name: `At a ${where}`, visibility: 'invite' }, ka[0].token)).j
    for (const a of ka.slice(1)) await api('POST', '/v1/worlds/join', { code: KW.code }, a.token)
    const kh = await open(ka[0], KW.id, 'Host')
    await kh.waitForFunction(() => window.__oth.coop.session.host !== 0, { timeout: 30000, polling: 200 })
    // (where: found on the host's own map)
    const at = await kh.evaluate((where) => {
      const o = window.__oth, map = o.world.map, M = map.meta, T = o.world.trees
      const dry = (x, z) => map.waterAt(x, z) === null && !map.drowned(x, z)
      const flat = (x, z) => { const y = map.height(x, z); let s = 0; for (let a = 0; a < 8; a++) s = Math.max(s, Math.abs(map.height(x + Math.cos(a * Math.PI / 4) * 3, z + Math.sin(a * Math.PI / 4) * 3) - y) / 3); return s < 0.25 }
      // (the host parked as a player would be: the game's own free place nearest r m from the place)
      const by = (l, r) => { const f = o.freeSpot(l.x + r, l.z, 0.4, 0, [], 0); return f ? { x: f.x, z: f.z, h: f.heading, name: l.name ?? l.kind } : null }
      if (where === 'garage') { const l = (M.landmarks ?? []).find((q) => q.kind === 'shop'); return l && by(l, 26) }
      if (where === 'tower') { const l = (M.landmarks ?? []).filter((q) => q.kind === 'tower')[2]; return l && by(l, 10) }
      if (where === 'isle') {
        // (the start lake's island: on its ring road — a road's point with water 200 m off every way)
        for (const L of M.outland?.trails?.lines ?? []) for (const [x, z] of L) if (map.onIsle(x, z) && dry(x, z) && flat(x, z)) return { x, z, h: 0, name: 'the island' }
        return null
      }
      // (a wood: 8 or more trees within 14 m, none within 3)
      let seed = 99
      const rnd = () => { let t = (seed += 0x6d2b79f5); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
      for (let n = 0; n < 4000; n++) {
        const x = (rnd() * 2 - 1) * 1800, z = (rnd() * 2 - 1) * 1800
        if (!dry(x, z) || !flat(x, z) || T.nearestIndex(x, z, 3, 0) >= 0) continue
        let c = 0
        for (let a = 0; a < 12; a++) if (T.nearestIndex(x + Math.cos(a * 0.5236) * 9, z + Math.sin(a * 0.5236) * 9, 4, 0) >= 0) c++
        if (c >= 8) return { x, z, h: rnd() * 6.28, name: 'a wood' }
      }
      return null
    }, where)
    if (!check(!!at, `a ${where} found on the map`)) { for (const b of browsers.splice(0)) await b.close(); continue }
    await kh.evaluate((s) => window.__oth.car.placeAt(s.x, s.z, s.h), at)
    await sleep(3000)
    const KH = await look(kh)
    console.log(`   the host by ${at.name} at (${KH.x.toFixed(0)}, ${KH.z.toFixed(0)})`)
    const kj = await Promise.all(ka.slice(1).map((a, i) => open(a, KW.id, names[i + 1])))
    await sleep(22000)
    const before = [await look(kh), ...(await Promise.all(kj.map(look)))]
    await sleep(8000)
    const after = [await look(kh), ...(await Promise.all(kj.map(look)))]
    for (let i = 1; i < 4; i++) console.log(`   ${names[i]}, bay ${after[i].bay}: (${after[i].x.toFixed(1)}, ${after[i].z.toFixed(1)}) — ${Math.hypot(after[i].x - KH.x, after[i].z - KH.z).toFixed(1)} m from the host, moved ${Math.hypot(after[i].x - before[i].x, after[i].z - before[i].z).toFixed(2)} m in 8 s left alone`)
    for (let i = 0; i < 4; i++) await (i ? kj[i - 1] : kh).screenshot({ path: `${out}/1d_${where}_${names[i]}.png` })
    check(Math.hypot(after[0].x - KH.x, after[0].z - KH.z) < 0.5, `the host not moved by their coming (${Math.hypot(after[0].x - KH.x, after[0].z - KH.z).toFixed(2)} m)`)
    check(after.slice(1).every((l) => Math.hypot(l.x - KH.x, l.z - KH.z) < 60), 'each joiner set down within 60 m of the host')
    check(after.every((l) => l.others === 3), `on every screen the three others drawn (${after.map((l) => l.others).join(', ')})`)
    check(after.every((l) => l.gaps.every((g) => g > 1.8)), `every two cars 1.8 m apart or more, box to box (the least gap ${Math.min(...after.flatMap((l) => l.gaps)).toFixed(2)} m)`)
    check(after.every((l, i) => Math.hypot(l.x - before[i].x, l.z - before[i].z) < 0.5), 'no car moves more than 0.5 m in 8 s left alone')
    check(after.every((l) => l.y - l.ground > -0.5 && l.y - l.ground < 2), 'every car on the ground')
    freeGround(after, `at a ${where}`)
    for (const b of browsers.splice(0)) await b.close()
  }
}

// ================================================================ 2 public
if (run('2')) {
console.log('\n— 2 · public —')
const pa = (await api('POST', '/v1/players', { name: 'Pub1' })).j, pb = (await api('POST', '/v1/players', { name: 'Pub2' })).j
const PW = (await api('POST', '/v1/sessions/public', {}, pa.token)).j
const pubId = PW.id ?? PW.world?.id
const p1 = await open(pa, pubId, 'Pub1')
await p1.waitForFunction(() => window.__oth.coop.session.host !== 0, { timeout: 30000, polling: 200 })
const hostSid = await p1.evaluate(() => window.__oth.coop.session.host)
const meSid = await p1.evaluate(() => window.__oth.coop.session.me.sid)
if (hostSid === meSid) await p1.evaluate((s) => window.__oth.car.placeAt(s.x + 40, s.z + 30, s.h), SHACK)
await sleep(3000)
const P1 = await look(p1)
await api('POST', '/v1/sessions/public', {}, pb.token)
const p2 = await open(pb, pubId, 'Pub2')
await sleep(10000)
const P2 = await look(p2)
const hostAt = await p2.evaluate((sid) => window.__oth.coop.remotes.whereIs(sid), P2.host)
console.log(`   the host sid ${P2.host} (Pub1 ${meSid}) at ${hostAt ? `(${hostAt.x.toFixed(0)}, ${hostAt.z.toFixed(0)})` : '—'}; Pub2 at (${P2.x.toFixed(0)}, ${P2.z.toFixed(0)})`)
check(!!hostAt && Math.hypot(P2.x - hostAt.x, P2.z - hostAt.z) < 40, 'the newcomer set down within 40 m of the public room\'s host')
check(P2.gaps.every((g) => g > 1.8), 'clear of every car by 1.8 m or more')
freeGround([P2], 'the public room')
await p2.screenshot({ path: `${out}/2_public.png` })
void P1
for (const b of browsers.splice(0)) await b.close()
}

// ================================================================ 3 solo
// (2026-12-15: a new game starts on the road under Fork Lookout at 09:00 — start.ts spawn; it was the ridge's knoll, 06:57)
if (run('3')) {
console.log('\n— 3 · solo: a new game on the road under Fork Lookout —')
const solo = await open(null, null, 'solo', [1522, 717])
await sleep(6000)
const s = await solo.evaluate(() => { const o = window.__oth; return { x: o.car.pos.x, z: o.car.pos.z, hour: o.hour } })
check(Math.hypot(s.x + 245, s.z + 341) < 3, `the car on the road under the tower (${s.x.toFixed(1)}, ${s.z.toFixed(1)})`)
check(Math.abs(s.hour - 9) < 0.2, `at 09:00 (${s.hour.toFixed(2)})`)
await solo.screenshot({ path: `${out}/3_solo.png` })
}
for (const b of browsers) await b.close()

check(errs.length === 0, `no page errors (${errs.length})`)
console.log(ok ? 'ALL PASS' : 'SOME FAILED')
process.exit(ok ? 0 : 1)
