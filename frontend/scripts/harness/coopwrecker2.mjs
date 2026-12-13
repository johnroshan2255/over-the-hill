// coopwrecker2.mjs [outDir] — TWO PLAYERS AND THE WRECKER (2026-12-14 — the user: "A and B click F to get in the wrecker …
// in A's screen he is in his own car, in B's screen both are in the wrecker … each user must be in a wrecker and each
// user's own car where they parked it … buy A a different car, B another, check every case"). Two players, each in a
// car of their own (CARA, CARB — not the start's), parked by the garage:
//   SAME  both press F at the wrecker's door at the same moment
//   APART A takes it, then (5 s on) B walks to the same garage's bay and takes one too
// after each, on BOTH screens: each player drawn in a wrecker; each one's own car drawn where they parked it (theirs
// as their left car, the other's as the other's); no car moved from where it stood; then both back in their own cars,
// in their own cars on both screens, nothing moved.
//   env: PORT (5201), TIER (low), CARA (bronc), CARB (e30), CASES (same,apart)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const out = process.argv[2] ?? 'coopwrecker2'
fs.mkdirSync(out, { recursive: true })
const PORT = process.env.PORT || 5201, BASE = `http://localhost:${PORT}`
const CARA = process.env.CARA || 'bronc', CARB = process.env.CARB || 'e30'
const CASES = (process.env.CASES || 'same,apart').split(',')
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (c, what) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${what}`); if (!c) ok = false; return c }
const api = async (method, path, body, token) => {
  const r = await fetch(BASE + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined })
  const j = await r.json().catch(() => null)
  if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${JSON.stringify(j)}`)
  return j
}
const accts = [await api('POST', '/v1/players', { name: 'Asha' }), await api('POST', '/v1/players', { name: 'Ravi' })]
const world = await api('POST', '/v1/worlds', { name: 'Two wreckers', map: 'valley' }, accts[0].token)
await api('POST', '/v1/worlds/join', { code: world.code }, accts[1].token)
const errs = [], browsers = []
const open = async (who, car) => {
  const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 600000, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--window-size=1100,620', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], defaultViewport: { width: 1100, height: 620 } })
  browsers.push(b)
  const page = await b.newPage()
  page.on('pageerror', (e) => { errs.push(`${who.name}: ${e.message}`); console.log(`[${who.name} pageerror]`, e.message) })
  page.on('console', (m) => { const t = m.text(); if (m.type() === 'error' && !/Failed to load resource/.test(t)) { errs.push(`${who.name}: ${t.slice(0, 200)}`); console.log(`[${who.name}]`, t.slice(0, 300)) } else if (/\[wr\]/.test(t)) console.log(`[${who.name}]`, t) })
  await page.evaluateOnNewDocument((acct) => localStorage.setItem('overhill.player.v1', JSON.stringify(acct)), { id: who.id, name: who.name, token: who.token })
  await page.goto(`${BASE}/?coop=${world.id}&tier=${process.env.TIER || 'low'}&hour=12&time=0&save=0&dpr=fixed&weaponsites=0&weather=clear&sound=0&tour=0&tips=0&companion=off&solorace=0&intro=0&car=${car}`, { waitUntil: 'load', timeout: 180_000 })
  await page.waitForFunction(() => window.__oth?.ready && window.__oth.coop, { timeout: 240_000, polling: 250 })
  return page
}
const A = await open(accts[0], CARA), B = await open(accts[1], CARB)
await sleep(5000)
const sid = (p) => p.evaluate(() => window.__oth.coop.session.me.sid)
const sA = await sid(A), sB = await sid(B)
const until = async (p, f, arg, ms = 15000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await p.evaluate(f, arg)) return true; await sleep(150) } return false }
const shoot = async (p, name) => { await p.bringToFront(); await sleep(250); await p.screenshot({ path: `${out}/${name}.png` }) }
const SHOP = 'Falls Road Garage'
const D = (a, b) => (a && b ? Math.hypot(a.x - b.x, a.z - b.z) : NaN)

/** what one screen shows: me (my car's id and place, the car I left), the other (their car's id and place, their left car) */
const view = (p, other) => p.evaluate((other) => {
  const o = window.__oth, W = o.wrecker, R = o.coop.remotes, a = R.avatars.get(other), rc = R.carOf(other)
  const pt = (r) => (r ? { x: +r.root.position.x.toFixed(2), z: +r.root.position.z.toFixed(2) } : null)
  return {
    me: { id: o.car.id, at: { x: +o.car.pos.x.toFixed(2), z: +o.car.pos.z.toFixed(2) }, onFoot: !!o.fuel.gate.onFoot },
    left: W.own ? { id: W.own.id, at: pt(W.own.rc), drawn: !!W.own.rc.model && !!W.own.rc.root.parent } : null,
    them: { id: rc?.id ?? null, at: rc?.root.userData.on ? pt(rc) : null, kind: a?.kind },
    theirLeft: a?.own ? { id: a.own.id, at: pt(a.own), drawn: !!a.own.model && !!a.own.root.userData.on } : null,
    bays: W.state.bays.filter((b) => b.drawn || b.taken || b.covered).map((b) => ({ shop: b.shop, taken: b.taken, covered: b.covered, drawn: b.drawn })),
  }
}, other)
/** both screens, printed */
const both = async (label) => { const va = await view(A, sB), vb = await view(B, sA); console.log(`  [${label}] A sees: ${JSON.stringify(va)}\n  [${label}] B sees: ${JSON.stringify(vb)}`); return { va, vb } }

/** each parked by the garage, apart: A 14 m out beside the door, B 22 m out on the other side */
const park = async () => {
  for (const [p, lx, lz] of [[A, 9, 14], [B, -9, 22]]) await p.evaluate((name, lx, lz) => { const o = window.__oth, s = o.shops.list.find((q) => q.l.name === name), c = o.car, at = o.shops.local(s, lx, 0, lz); c.physics.follow(at.x, at.z); c.placeAt(at.x, at.z, s.l.rot) }, SHOP, lx, lz)
  await sleep(4000)
  return { a: await A.evaluate(() => ({ x: window.__oth.car.pos.x, z: window.__oth.car.pos.z })), b: await B.evaluate(() => ({ x: window.__oth.car.pos.x, z: window.__oth.car.pos.z })) }
}
/** out on foot, then at the door of the garage's wrecker (its bay's drawn one, or where it stands) */
const toWreckerDoor = async (p) => {
  await p.evaluate(() => window.__oth.foot())
  await until(p, () => window.__oth.hero.state === 'move' && !window.__oth.fuel.gate.cut, null, 15000)
  await until(p, (name) => window.__oth.wrecker.bays.some((b) => b.shop.l.name === name && b.rc?.model), SHOP, 20000)
  return p.evaluate((name) => {
    const o = window.__oth, b = o.wrecker.bays.find((b) => b.shop.l.name === name)
    const rc = b.rc, d = rc.driverSeat.door.clone().applyQuaternion(rc.root.quaternion).add(rc.root.position)
    o.hero.shift(d.x - o.hero.pos.x, o.height(d.x, d.z) + 0.05 - o.hero.pos.y, d.z - o.hero.pos.z)
    const S = o.coop.session, ws = [...S.remotes.values()].map((q) => { const c = o.coop.remotes.carOf(q.sid); return { car: q.car, d: c ? +Math.hypot(c.root.position.x - b.home.x, c.root.position.z - b.home.z).toFixed(1) : null } })
    return { covered: b.covered, taken: b.taken, near: !!o.wrecker.near(), home: [+b.home.x.toFixed(1), +b.home.z.toFixed(1)], ws, me: +Math.hypot(o.car.pos.x - b.home.x, o.car.pos.z - b.home.z).toFixed(1) }
  }, SHOP)
}
const inWrecker = (p) => until(p, () => window.__oth.car.id === 'wrecker' && !window.__oth.fuel.gate.onFoot && !window.__oth.fuel.gate.cut, null, 25000)
/** back in their own car: out of the wrecker, to their left car's door, F */
const backInOwn = async (p, id) => {
  await p.evaluate(() => window.__oth.foot())
  await until(p, () => window.__oth.hero.state === 'move' && !window.__oth.fuel.gate.cut, null, 15000)
  await p.evaluate(() => { const o = window.__oth, rc = o.wrecker.own.rc, d = rc.driverSeat.door.clone().applyQuaternion(rc.root.quaternion).add(rc.root.position); o.hero.shift(d.x - o.hero.pos.x, o.height(d.x, d.z) + 0.05 - o.hero.pos.y, d.z - o.hero.pos.z) })
  await sleep(400)
  await p.evaluate(() => window.__oth.foot())
  return until(p, (id) => window.__oth.car.id === id && !window.__oth.fuel.gate.onFoot && !window.__oth.fuel.gate.cut, id, 25000)
}
/** the checks once both are in wreckers */
const checkInWreckers = async (label, parked) => {
  await sleep(3500)
  const { va, vb } = await both(label)
  check(va.me.id === 'wrecker' && vb.me.id === 'wrecker', `${label}: each in a wrecker in their own game (A ${va.me.id}, B ${vb.me.id})`)
  check(va.them.id === 'wrecker', `${label}: A's screen draws B in a wrecker (${va.them.id})`)
  check(vb.them.id === 'wrecker', `${label}: B's screen draws A in a wrecker (${vb.them.id})`)
  check(va.left?.id === CARA && va.left.drawn && D(va.left.at, parked.a) < 0.6, `${label}: A's screen — A's ${CARA} where A parked it (${D(va.left?.at, parked.a).toFixed(2)} m off)`)
  check(vb.left?.id === CARB && vb.left.drawn && D(vb.left.at, parked.b) < 0.6, `${label}: B's screen — B's ${CARB} where B parked it (${D(vb.left?.at, parked.b).toFixed(2)} m off)`)
  check(va.theirLeft?.id === CARB && va.theirLeft.drawn && D(va.theirLeft.at, parked.b) < 0.6, `${label}: A's screen — B's ${CARB} where B parked it (${va.theirLeft?.id}, ${D(va.theirLeft?.at, parked.b).toFixed(2)} m off)`)
  check(vb.theirLeft?.id === CARA && vb.theirLeft.drawn && D(vb.theirLeft.at, parked.a) < 0.6, `${label}: B's screen — A's ${CARA} where A parked it (${vb.theirLeft?.id}, ${D(vb.theirLeft?.at, parked.a).toFixed(2)} m off)`)
  check(D(va.me.at, vb.me.at) > 2.5, `${label}: the two wreckers not in one place (${D(va.me.at, vb.me.at).toFixed(2)} m apart)`)
  check(D(va.them.at, vb.me.at) < 1.5 && D(vb.them.at, va.me.at) < 1.5, `${label}: each wrecker drawn where it is on the other's screen (${D(va.them.at, vb.me.at).toFixed(2)} / ${D(vb.them.at, va.me.at).toFixed(2)} m)`)
  await A.evaluate(() => { const o = window.__oth; o.cam?.top?.() })
  await shoot(A, `${label}_a`); await shoot(B, `${label}_b`)
}
const checkBack = async (label, parked) => {
  check(await backInOwn(A, CARA), `${label}: A back in its ${CARA}`)
  check(await backInOwn(B, CARB), `${label}: B back in its ${CARB}`)
  await sleep(3500)
  const { va, vb } = await both(`${label} back`)
  check(D(va.me.at, parked.a) < 1.2 && D(vb.me.at, parked.b) < 1.2, `${label}: each own car where it was parked (A ${D(va.me.at, parked.a).toFixed(2)} m, B ${D(vb.me.at, parked.b).toFixed(2)} m)`)
  check(va.them.id === CARB && D(va.them.at, vb.me.at) < 1.5, `${label}: A's screen draws B in its ${CARB} where it is (${va.them.id}, ${D(va.them.at, vb.me.at).toFixed(2)} m)`)
  check(vb.them.id === CARA && D(vb.them.at, va.me.at) < 1.5, `${label}: B's screen draws A in its ${CARA} where it is (${vb.them.id}, ${D(vb.them.at, va.me.at).toFixed(2)} m)`)
  check(!va.left && !vb.left && !va.theirLeft?.drawn && !vb.theirLeft?.drawn, `${label}: no left cars drawn any more`)
}

if (CASES.includes('same')) {
  console.log('\n— SAME: both press F at the wrecker at the same moment —')
  const parked = await park()
  const [da, db] = await Promise.all([toWreckerDoor(A), toWreckerDoor(B)])
  console.log('  at the door:', JSON.stringify(da), JSON.stringify(db))
  await Promise.all([A.evaluate(() => window.__oth.foot()), B.evaluate(() => window.__oth.foot())])
  const [ia, ib] = await Promise.all([inWrecker(A), inWrecker(B)])
  check(ia && ib, `same: both got into a wrecker (A ${ia}, B ${ib})`)
  await checkInWreckers('same', parked)
  await checkBack('same', parked)
}
if (CASES.includes('apart')) {
  console.log('\n— APART: A takes the wrecker, then B —')
  const parked = await park()
  await toWreckerDoor(A)
  await A.evaluate(() => window.__oth.foot())
  check(await inWrecker(A), 'apart: A in the wrecker')
  // (A drives it off a few metres, as a player does)
  await A.bringToFront(); await A.keyboard.down('KeyW'); await sleep(1500); await A.keyboard.up('KeyW'); await A.keyboard.down('Space'); await sleep(1500); await A.keyboard.up('Space')
  await sleep(3000)
  const db = await toWreckerDoor(B)
  console.log('  B at the bay:', JSON.stringify(db))
  check(db.near, "apart: B finds a wrecker at the garage's bay to take")
  await B.evaluate(() => window.__oth.foot())
  check(await inWrecker(B), 'apart: B in a wrecker too')
  await checkInWreckers('apart', parked)
  await checkBack('apart', parked)
}
check(errs.length === 0, `no errors (${errs.length})`)
console.log(ok ? '\nALL PASS' : '\nSOME FAILED')
for (const b of browsers) await b.close()
process.exit(ok ? 0 : 1)
